import crypto from 'crypto';
import fsp from 'fs/promises';
import os from 'os';
import path from 'path';
import { Writable } from 'stream';
import { AppError } from '../../src/utils/AppError';
import { ManagedSnapshotIndexCache } from '../../src/utils/restic/ManagedSnapshotIndex';
import {
	MINIO_OBJECT_LIMITS,
	MinioObjectService,
	type MinioObjectQuery,
	type MinioSnapshotReader,
} from '../../src/services/MinioObjectService';
import type { ManagedSnapshotFiles } from '../../src/services/RemoteRepositoryRecoveryService';
import type { SelectedDownloadHeaders } from '../../src/utils/restic/SelectedSnapshotDownload';
import { readFixtureArchive, source, type FixtureEntry } from '../utils/minioObjects/fixture';

// Data folders written by a real MinIO server; see backend/__tests__/fixtures/minioObjects.
const DATA = '/srv/example-app/minio';
const ERASURE = '/srv/example-app/minio-erasure';
const SNAPSHOT = 'a'.repeat(64);
const baseEntries = () =>
	new Map<string, FixtureEntry>([
		...readFixtureArchive('xl-single.tar.gz', DATA),
		...readFixtureArchive('erasure-drive1.tar.gz', ERASURE),
	]);
const file = (data: Buffer | string): FixtureEntry => ({
	path: '',
	type: 'file',
	data: Buffer.from(data),
	mtime: new Date('2026-11-20T00:00:00Z'),
});
const dir = (): FixtureEntry => ({
	path: '',
	type: 'dir',
	data: Buffer.alloc(0),
	mtime: new Date('2026-11-20T00:00:00Z'),
});

/** Index, file reads and pattern restores over in-memory snapshot entries, like the recovery service. */
class FixtureSnapshots implements MinioSnapshotReader {
	indexing = 0;
	sessions = 0;
	restores: string[][] = [];
	/** Snapshot paths and bytes written by each restore call. */
	restored: { paths: string[]; bytes: number }[] = [];
	/** Runs before a restore call writes; may skip a file to simulate an incomplete restore. */
	beforeRestore?: (call: number) => Promise<void> | void;
	skipRestore?: (call: number, name: string) => boolean;
	reads: string[] = [];
	readonly cache: ManagedSnapshotIndexCache;
	constructor(
		readonly entries: Map<string, FixtureEntry>,
		root: string
	) {
		this.cache = new ManagedSnapshotIndexCache(path.join(root, 'indexes'));
	}
	async snapshotIndexStatus() {
		if (this.indexing > 0) {
			this.indexing--;
			return { status: 'indexing' as const, snapshotId: SNAPSHOT, entries: 12, elapsedMs: 5 };
		}
		return { status: 'ready' as const, snapshotId: SNAPSHOT };
	}
	leases = 0;
	private populate = async (append: (node: any) => void) => {
		for (const [name, entry] of [...this.entries.entries()].sort(([a], [b]) => (a < b ? -1 : 1)))
			append({
				struct_type: 'node',
				path: name,
				name: path.posix.basename(name),
				type: entry.type,
				size: entry.type === 'file' ? entry.data.length : 0,
				mtime: entry.mtime.toISOString(),
			});
	};
	private get key() {
		return ManagedSnapshotIndexCache.key({ snapshot: SNAPSHOT, entries: this.entries.size });
	}
	async withSnapshotIndex<T>(
		_backupId: string,
		consume: (index: ManagedSnapshotFiles['index']) => Promise<T> | T
	) {
		this.leases++;
		return this.cache.use(this.key, this.populate, consume);
	}
	/** The signal of the latest session; aborting it stops a real Restic restore. */
	signal?: AbortSignal;
	async withSnapshotFiles<T>(
		_backupId: string,
		consume: (files: ManagedSnapshotFiles) => Promise<T>,
		signal?: AbortSignal
	) {
		this.sessions++;
		this.signal = signal;
		return this.cache.use(
			ManagedSnapshotIndexCache.key({ snapshot: SNAPSHOT, entries: this.entries.size }),
			async append => {
				for (const [name, entry] of [...this.entries.entries()].sort(([a], [b]) =>
					a < b ? -1 : 1
				))
					append({
						struct_type: 'node',
						path: name,
						name: path.posix.basename(name),
						type: entry.type,
						size: entry.type === 'file' ? entry.data.length : 0,
						mtime: entry.mtime.toISOString(),
					});
			},
			index =>
				consume({
					snapshotId: SNAPSHOT,
					index,
					readFile: async (itemPath, output) => {
						this.reads.push(itemPath);
						const entry = this.entries.get(itemPath);
						if (!entry || entry.type !== 'file')
							throw new AppError(404, 'Snapshot file not found.');
						for (let offset = 0; offset < entry.data.length || offset === 0; offset += 65536) {
							const chunk = entry.data.subarray(offset, offset + 65536);
							if (!chunk.length) break;
							await new Promise<void>((resolve, reject) =>
								output.write(chunk, error => (error ? reject(error) : resolve()))
							);
						}
					},
					restoreFiles: async (includes, target) => {
						// Like the recovery service: Restic restores into an empty workspace only.
						if ((await fsp.readdir(target)).length)
							throw new AppError(409, 'The restore workspace must be an empty private directory.');
						const call = this.restores.push(includes);
						await this.beforeRestore?.(call);
						// Restic semantics: `**` spans zero or more folders, `*` stays within a name.
						const patterns = includes.map(
							include =>
								new RegExp(
									'^' +
										include
											.split('/**/')
											.map(part =>
												part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\*/g, '[^/]*')
											)
											.join('/(?:.*/)?') +
										'$'
								)
						);
						const written = { paths: [] as string[], bytes: 0 };
						this.restored.push(written);
						for (const [name, entry] of this.entries)
							if (
								entry.type === 'file' &&
								patterns.some(pattern => pattern.test(name)) &&
								!this.skipRestore?.(call, name)
							) {
								const local = path.join(target, ...name.slice(1).split('/'));
								await fsp.mkdir(path.dirname(local), { recursive: true });
								await fsp.writeFile(local, entry.data);
								written.paths.push(name);
								written.bytes += entry.data.length;
							}
						return { files_restored: written.paths.length, bytes_restored: written.bytes };
					},
				})
		);
	}
}

const collect = () => {
	const chunks: Buffer[] = [];
	return {
		chunks,
		output: new Writable({
			write(chunk: Buffer, _encoding, done) {
				chunks.push(chunk);
				done();
			},
		}),
	};
};

describe('MinioObjectService', () => {
	let root: string;
	let snapshots: FixtureSnapshots;
	let service: MinioObjectService;
	const setup = async (entries = baseEntries(), limits = MINIO_OBJECT_LIMITS) => {
		snapshots = new FixtureSnapshots(entries, root);
		service = new MinioObjectService(snapshots, path.join(root, 'catalogs'), limits);
	};
	const reset = async (entries = baseEntries(), limits = MINIO_OBJECT_LIMITS) => {
		await service.close();
		await snapshots.cache.close();
		await setup(entries, limits);
	};
	beforeEach(async () => {
		root = await fsp.mkdtemp(path.join(os.tmpdir(), 'minio-objects-'));
		await setup();
	});
	afterEach(async () => {
		jest.restoreAllMocks();
		await service.close();
		await snapshots.cache.close();
		await fsp.rm(root, { recursive: true, force: true });
	});

	const ready = async (query: MinioObjectQuery) => {
		for (let attempt = 0; attempt < 400; attempt++) {
			const page = await service.page('backup-01', query);
			if (page.status === 'ready') return page;
			await new Promise(resolve => setTimeout(resolve, 5));
		}
		throw new Error('catalog did not become ready');
	};
	const download = async (query: MinioObjectQuery, id: number, headOnly = false) => {
		const { chunks, output } = collect();
		let headers: SelectedDownloadHeaders | undefined;
		await service.download(
			'backup-01',
			id,
			query,
			output,
			new AbortController().signal,
			value => (headers = value),
			headOnly
		);
		return { content: Buffer.concat(chunks), headers: headers! };
	};
	const sha256 = (value: Buffer) => crypto.createHash('sha256').update(value).digest('hex');
	const bucket = (name: string, extra: Partial<MinioObjectQuery> = {}): MinioObjectQuery => ({
		dataDir: DATA,
		bucket: name,
		...extra,
	});

	it('finds the MinIO data folders of a snapshot once its index is ready', async () => {
		snapshots.indexing = 1;
		expect(await service.dataDirectories('backup-01')).toMatchObject({
			status: 'indexing',
			entries: 12,
		});
		const result = await service.dataDirectories('backup-01');
		expect(result).toEqual({
			status: 'ready',
			dataDirs: [
				// Snapshot path order: '-' sorts before '/'.
				{
					path: ERASURE,
					format: 'xl',
					drives: 4,
					supported: false,
					bucketsTruncated: false,
					buckets: [
						{
							name: 'erasure-bucket',
							objects: 1,
							metadataBytes: expect.any(Number),
							legacyObjects: 0,
						},
					],
				},
				{
					path: DATA,
					format: 'xl-single',
					drives: 1,
					supported: true,
					bucketsTruncated: false,
					buckets: [
						{
							name: 'example-bucket',
							objects: 11,
							metadataBytes: expect.any(Number),
							legacyObjects: 0,
						},
						{
							name: 'versioned-bucket',
							objects: 3,
							metadataBytes: expect.any(Number),
							legacyObjects: 0,
						},
					],
				},
			],
		});
		await service.dataDirectories('backup-01');
		expect(snapshots.sessions).toBe(1); // cached per snapshot
		expect(snapshots.reads).toEqual([
			`${ERASURE}/.minio.sys/format.json`,
			`${DATA}/.minio.sys/format.json`,
		]);
	});

	it('decides from the index alone that a snapshot holds no MinIO data', async () => {
		const entries = new Map<string, FixtureEntry>([
			['/srv', { ...dir(), path: '/srv' }],
			['/srv/example-app', { ...dir(), path: '/srv/example-app' }],
			['/srv/example-app/format.json', file('{"format":"xl-single"}')],
		]);
		await reset(entries);
		expect(await service.dataDirectories('backup-01')).toEqual({ status: 'ready', dataDirs: [] });
		expect(snapshots.leases).toBe(1);
		expect(snapshots.sessions).toBe(0);
		expect(snapshots.reads).toEqual([]);
	});

	it('lists a bucket like S3 with folders, search and sorting, from restored metadata only', async () => {
		const first = await service.page('backup-01', bucket('example-bucket'));
		expect(first.status).toBe('indexing');
		const page = await ready(bucket('example-bucket'));
		expect(snapshots.restores).toEqual([[`${DATA}/example-bucket/**/xl.meta`]]);
		expect(page.counts).toEqual({
			objects: 11,
			deleted: 0,
			unsupported: 1,
			versions: 11,
			bytes: expect.any(Number),
		});
		expect(page.folders.map(folder => folder.prefix)).toEqual([
			'data/',
			'docs/',
			'dokumen/',
			'exports/',
			'folder/',
			'logs/',
			'secret/',
			'uploads/',
		]);
		expect(page.items.map(item => item.key)).toEqual(['empty.txt', 'hello.txt']);
		expect(page.items[1]).toMatchObject({
			size: 18,
			etag: source('hello.txt').md5,
			contentType: 'text/plain',
			versionId: 'null',
			latest: true,
			inline: true,
			status: 'supported',
			reason: null,
		});

		const logs = await ready(
			bucket('example-bucket', { prefix: 'logs/', sort: 'size', order: 'desc' })
		);
		expect(logs.items.map(item => [item.key, item.size, item.compressed])).toEqual([
			['logs/app.log', source('app.log').size, true],
			['logs/small.log', source('small.log').size, true],
		]);
		const folder = await ready(bucket('example-bucket', { prefix: 'folder/' }));
		expect(folder.items.map(item => [item.key, item.status])).toEqual([['folder/', 'directory']]);
		const secret = await ready(bucket('example-bucket', { prefix: 'secret/' }));
		expect(secret.items[0]).toMatchObject({ status: 'encrypted', size: null, etag: null });
		expect(secret.items[0].reason).toMatch(/server-side encryption/);
		const search = await ready(bucket('example-bucket', { search: 'LAPORAN' }));
		expect(search.folders).toEqual([]);
		expect(search.items.map(item => item.key)).toEqual(['dokumen/laporan akhir é.txt']);
		const paged = await ready(
			bucket('example-bucket', { search: '.', limit: 4, offset: 4, sort: 'key' })
		);
		expect(paged).toMatchObject({ total: 10, offset: 4, limit: 4, nextOffset: 8 });
		expect(paged.folderTotal).toBe(0);

		// Inline data never stays on disk: only the catalog database remains.
		const catalogs = path.join(root, 'catalogs');
		const [catalog] = await fsp.readdir(catalogs);
		expect(await fsp.readdir(path.join(catalogs, catalog))).toEqual(['catalog.sqlite']);
		expect(snapshots.restores).toHaveLength(1);
	});

	it('lists versions and delete markers of a versioned bucket', async () => {
		const latest = await ready(bucket('versioned-bucket'));
		expect(latest.counts).toMatchObject({ objects: 2, deleted: 1, versions: 7 });
		expect(latest.items.map(item => [item.key, item.deleteMarker, item.versions])).toEqual([
			['kept.bin', false, 2],
			['legacy.txt', false, 2],
			['notes.txt', true, 3],
		]);
		expect(latest.items[2].reason).toMatch(/delete marker/);
		const all = await ready(bucket('versioned-bucket', { versions: 'all' }));
		expect(
			all.items
				.filter(item => item.key === 'notes.txt')
				.map(item => [item.latest, item.deleteMarker, item.size])
		).toEqual([
			[true, true, 0],
			[false, false, source('notes-v2.txt').size],
			[false, false, source('notes-v1.txt').size],
		]);
		expect(all.items.find(item => item.key === 'legacy.txt' && !item.latest)!.versionId).toBe(
			'null'
		);
	});

	it('downloads every supported object version as its original file', async () => {
		const files: Record<string, string> = {
			'hello.txt': 'hello.txt',
			'empty.txt': 'empty.txt',
			'dokumen/laporan akhir é.txt': 'laporan.txt',
			'docs/report.bin': 'report.bin',
			'data/large.bin': 'large.bin',
			'uploads/multipart.bin': 'multipart.bin',
			'logs/app.log': 'app.log',
			'logs/small.log': 'small.log',
			'exports/table.csv': 'table.csv',
		};
		const page = await ready(bucket('example-bucket', { search: '/', limit: 500 }));
		const root = await ready(bucket('example-bucket'));
		for (const item of [...page.items, ...root.items].filter(
			value => value.status === 'supported'
		)) {
			const head = await download(bucket('example-bucket'), item.id, true);
			expect(head.content.length).toBe(0);
			expect(head.headers.length).toBe(item.size);
			const { content, headers } = await download(bucket('example-bucket'), item.id);
			expect(sha256(content)).toBe(source(files[item.key]).sha256);
			expect(headers).toMatchObject({
				contentType: 'application/octet-stream',
				length: source(files[item.key]).size,
			});
		}
		const laporan = page.items.find(item => item.key.startsWith('dokumen/'))!;
		expect((await download(bucket('example-bucket'), laporan.id, true)).headers).toMatchObject({
			fileName: 'laporan akhir _.txt',
			utf8FileName: 'laporan akhir é.txt',
		});

		const versions = await ready(bucket('versioned-bucket', { versions: 'all' }));
		const notes = versions.items.filter(item => item.key === 'notes.txt' && !item.deleteMarker);
		expect(sha256((await download(bucket('versioned-bucket'), notes[1].id)).content)).toBe(
			source('notes-v1.txt').sha256
		);
		const legacy = versions.items.find(
			item => item.key === 'legacy.txt' && item.versionId === 'null'
		)!;
		expect(sha256((await download(bucket('versioned-bucket'), legacy.id)).content)).toBe(
			source('legacy-v1.txt').sha256
		);
	});

	it('refuses versions it cannot read, unknown objects and catalogs that are not ready', async () => {
		await expect(download(bucket('example-bucket'), 1)).rejects.toMatchObject({ statusCode: 409 });
		const secret = await ready(bucket('example-bucket', { prefix: 'secret/' }));
		await expect(download(bucket('example-bucket'), secret.items[0].id)).rejects.toMatchObject({
			statusCode: 409,
			message: expect.stringMatching(/server-side encryption/),
		});
		const folder = await ready(bucket('example-bucket', { prefix: 'folder/' }));
		await expect(download(bucket('example-bucket'), folder.items[0].id)).rejects.toMatchObject({
			statusCode: 409,
		});
		await expect(download(bucket('example-bucket'), 99_999)).rejects.toMatchObject({
			statusCode: 404,
		});
		await expect(download(bucket('example-bucket'), 0)).rejects.toMatchObject({ statusCode: 400 });
		const versioned = await ready(bucket('versioned-bucket'));
		const marker = versioned.items.find(item => item.deleteMarker)!;
		await expect(download(bucket('versioned-bucket'), marker.id)).rejects.toMatchObject({
			statusCode: 409,
		});
	});

	it('pages through every folder of a level first, then its objects', async () => {
		const page = (extra: Partial<MinioObjectQuery>) =>
			ready(bucket('example-bucket', { limit: 3, ...extra }));
		const listed = (value: Awaited<ReturnType<typeof page>>) => [
			...value.folders.map(folder => folder.prefix),
			...value.items.map(item => item.key),
		];
		const first = await page({ offset: 0 });
		expect(first).toMatchObject({ folderTotal: 8, total: 2, offset: 0, nextOffset: 3 });
		expect(listed(first)).toEqual(['data/', 'docs/', 'dokumen/']);
		// A page holding the last folders continues with the first objects.
		const boundary = await page({ offset: 6 });
		expect(listed(boundary)).toEqual(['secret/', 'uploads/', 'empty.txt']);
		expect(boundary.nextOffset).toBe(9);
		const last = await page({ offset: 9 });
		expect(listed(last)).toEqual(['hello.txt']);
		expect(last.nextOffset).toBeNull();
		expect((await page({ offset: 10 })).nextOffset).toBeNull();

		// Every entry once, whichever page size.
		const walked: string[] = [];
		for (let offset: number | null = 0; offset !== null; ) {
			const value: Awaited<ReturnType<typeof page>> = await page({ offset, limit: 4 });
			walked.push(...listed(value));
			offset = value.nextOffset;
		}
		expect(walked).toEqual([...listed(await page({ limit: 100 }))]);
		expect(walked).toHaveLength(10);

		// Folders follow the key order; sorting by size orders the objects only.
		expect(listed(await page({ order: 'desc', sort: 'key' }))).toEqual([
			'uploads/',
			'secret/',
			'logs/',
		]);
		const bySize = await page({ sort: 'size', order: 'desc', offset: 6 });
		expect(listed(bySize)).toEqual(['secret/', 'uploads/', 'hello.txt']);
		// Folder counts are kept per level; a deeper level has its own.
		expect((await page({ prefix: 'dokumen/' })).folderTotal).toBe(0);
		expect((await page({})).folderTotal).toBe(8);
	});

	it('cancels a bucket list while its metadata is restored, and lists it again only on retry', async () => {
		// A real session stops Restic on abort; the restore then fails with a session error.
		snapshots.beforeRestore = () =>
			new Promise((_resolve, reject) =>
				snapshots.signal!.addEventListener('abort', () =>
					reject(Object.assign(new Error('restic was stopped'), { code: 'cancelled' }))
				)
			);
		await service.page('backup-01', bucket('example-bucket'));
		await new Promise<void>(resolve => {
			const wait = () => (snapshots.restores.length ? resolve() : setTimeout(wait, 5));
			wait();
		});
		expect(service.cancel('backup-01', { dataDir: DATA, bucket: 'other-bucket' })).toEqual({
			cancelled: false,
		});
		expect(service.cancel('backup-02', { dataDir: DATA, bucket: 'example-bucket' })).toEqual({
			cancelled: false,
		});
		expect(service.cancel('backup-01', { dataDir: DATA, bucket: 'example-bucket' })).toEqual({
			cancelled: true,
		});
		await expect(ready(bucket('example-bucket'))).rejects.toMatchObject({
			statusCode: 409,
			message: 'The MinIO object list was cancelled.',
		});
		// Nothing of the cancelled list stays on disk, and polling never restarts it.
		expect(await fsp.readdir(path.join(root, 'catalogs'))).toEqual([]);
		await expect(service.page('backup-01', bucket('example-bucket'))).rejects.toMatchObject({
			statusCode: 409,
		});
		expect(snapshots.restores).toHaveLength(1);
		expect(service.cancel('backup-01', { dataDir: DATA, bucket: 'example-bucket' })).toEqual({
			cancelled: false,
		});

		snapshots.beforeRestore = undefined;
		await service.page('backup-01', bucket('example-bucket', { retry: true }));
		expect((await ready(bucket('example-bucket'))).counts.objects).toBe(11);
		expect(snapshots.restores).toHaveLength(2);
	});

	it('refuses erasure-coded deployments, unknown folders and buckets', async () => {
		await expect(
			service.page('backup-01', { dataDir: ERASURE, bucket: 'erasure-bucket' })
		).rejects.toMatchObject({
			statusCode: 409,
			message: expect.stringMatching(/4 drives/),
		});
		await expect(service.page('backup-01', bucket('missing-bucket'))).rejects.toMatchObject({
			statusCode: 404,
		});
		await expect(
			service.page('backup-01', { dataDir: '/srv/other', bucket: 'example-bucket' })
		).rejects.toMatchObject({ statusCode: 404 });
		await expect(service.page('backup-01', bucket('../etc'))).rejects.toMatchObject({
			statusCode: 400,
		});
		expect(snapshots.restores).toEqual([]);
	});

	it('never completes a download whose content does not match the ETag', async () => {
		const page = await ready(bucket('example-bucket', { prefix: 'data/' }));
		const part = [...snapshots.entries.keys()].find(
			name => name.startsWith(`${DATA}/example-bucket/data/large.bin/`) && name.endsWith('/part.1')
		)!;
		const original = snapshots.entries.get(part)!;
		const damaged = Buffer.from(original.data);
		damaged[1_500_000] ^= 0x20;
		snapshots.entries.set(part, { ...original, data: damaged });
		const { chunks, output } = collect();
		await expect(
			service.download(
				'backup-01',
				page.items[0].id,
				bucket('example-bucket'),
				output,
				new AbortController().signal,
				() => undefined
			)
		).rejects.toMatchObject({
			statusCode: 422,
			message: expect.stringMatching(/does not match the object ETag/),
		});
		expect(Buffer.concat(chunks).length).toBeLessThan(source('large.bin').size);
	});

	it('refuses a download when the snapshot metadata differs from the catalog or a part file is incomplete', async () => {
		const page = await ready(bucket('example-bucket'));
		const hello = page.items.find(item => item.key === 'hello.txt')!;
		snapshots.entries.set(
			`${DATA}/example-bucket/hello.txt/xl.meta`,
			snapshots.entries.get(`${DATA}/example-bucket/empty.txt/xl.meta`)!
		);
		await expect(download(bucket('example-bucket'), hello.id)).rejects.toMatchObject({
			statusCode: 409,
		});

		const entries = baseEntries();
		const part = [...entries.keys()].find(
			name => name.includes('/docs/report.bin/') && name.endsWith('/part.1')
		)!;
		entries.set(part, { ...entries.get(part)!, data: entries.get(part)!.data.subarray(0, 1000) });
		await reset(entries);
		const docs = await ready(bucket('example-bucket', { prefix: 'docs/' }));
		await expect(download(bucket('example-bucket'), docs.items[0].id)).rejects.toMatchObject({
			statusCode: 422,
			message: expect.stringMatching(/missing or incomplete/),
		});
	});

	it('labels damaged and pre-2020 metadata instead of failing the bucket', async () => {
		const entries = baseEntries();
		const meta = `${DATA}/example-bucket/hello.txt/xl.meta`;
		const damaged = Buffer.from(entries.get(meta)!.data);
		damaged[40] ^= 0x01;
		entries.set(meta, { ...entries.get(meta)!, data: damaged });
		entries.set(`${DATA}/example-bucket/old`, { ...dir(), path: `${DATA}/example-bucket/old` });
		entries.set(`${DATA}/example-bucket/old/report.pdf`, {
			...dir(),
			path: `${DATA}/example-bucket/old/report.pdf`,
		});
		entries.set(
			`${DATA}/example-bucket/old/report.pdf/xl.json`,
			file('{"version":"1.0.1","format":"xl"}')
		);
		await reset(entries);
		const page = await ready(bucket('example-bucket'));
		expect(page.items.find(item => item.key === 'hello.txt')).toMatchObject({
			status: 'metadata-invalid',
			size: null,
		});
		const old = await ready(bucket('example-bucket', { prefix: 'old/' }));
		expect(old.items).toMatchObject([{ key: 'old/report.pdf', status: 'legacy-format' }]);
		expect(page.counts.unsupported).toBe(3);
	});

	it('enforces the metadata, version and path limits before restoring anything', async () => {
		await reset(baseEntries(), { ...MINIO_OBJECT_LIMITS, metadataBytes: 100 });
		await service.page('backup-01', bucket('example-bucket'));
		await expect(ready(bucket('example-bucket'))).rejects.toMatchObject({ statusCode: 413 });
		expect(snapshots.restores).toEqual([]);

		await reset(baseEntries(), { ...MINIO_OBJECT_LIMITS, maxVersions: 5 });
		await expect(ready(bucket('versioned-bucket'))).rejects.toMatchObject({ statusCode: 413 });

		const entries = baseEntries();
		entries.set(`${DATA}/example-bucket/odd`, { ...dir(), path: '' });
		entries.set(`${DATA}/example-bucket/odd/xl.meta`, { ...dir(), path: '' });
		await reset(entries);
		await expect(ready(bucket('example-bucket'))).rejects.toMatchObject({
			statusCode: 409,
			message: expect.stringMatching(/named xl.meta/),
		});

		const glob = new Map<string, FixtureEntry>();
		for (const [name, entry] of readFixtureArchive('xl-single.tar.gz', '/srv/example-app/minio[1]'))
			glob.set(name, entry);
		await reset(glob);
		await expect(
			ready({ dataDir: '/srv/example-app/minio[1]', bucket: 'example-bucket' })
		).rejects.toMatchObject({
			statusCode: 409,
			message: expect.stringMatching(/characters/),
		});
		expect(snapshots.restores).toEqual([]);
	});

	it('keeps a failed build failed until an explicit retry', async () => {
		await reset(baseEntries(), { ...MINIO_OBJECT_LIMITS, metadataBytes: 100 });
		await expect(ready(bucket('example-bucket'))).rejects.toMatchObject({ statusCode: 413 });
		await expect(service.page('backup-01', bucket('example-bucket'))).rejects.toMatchObject({
			statusCode: 413,
		});
		const retried = await service.page('backup-01', { ...bucket('example-bucket'), retry: true });
		expect(retried.status).toBe('indexing');
	});

	describe('metadata batches', () => {
		const metadata = (name = 'example-bucket', entries = baseEntries()) =>
			[...entries].filter(
				([item, entry]) =>
					entry.type === 'file' && item.startsWith(`${DATA}/${name}/`) && item.endsWith('/xl.meta')
			);
		const largest = () => Math.max(...metadata().map(([, entry]) => entry.data.length));
		const total = () => metadata().reduce((sum, [, entry]) => sum + entry.data.length, 0);
		/** Every version of a bucket, walked folder by folder. */
		const everything = async (name: string) => {
			const rows: unknown[][] = [];
			const walk = async (prefix: string) => {
				const page = await ready(bucket(name, { prefix, versions: 'all', limit: 500 }));
				for (const item of page.items)
					rows.push([item.key, item.versionId, item.latest, item.size, item.etag, item.status]);
				for (const folder of page.folders) await walk(folder.prefix);
			};
			await walk('');
			const sorted = rows.map(row => JSON.stringify(row)).sort();
			return { counts: (await ready(bucket(name))).counts, rows: sorted };
		};
		const until = async <T>(probe: () => Promise<T | undefined>) => {
			for (let attempt = 0; attempt < 400; attempt++) {
				const value = await probe();
				if (value !== undefined) return value;
				await new Promise(resolve => setTimeout(resolve, 5));
			}
			throw new Error('condition not reached');
		};
		const batched = (extra: Partial<typeof MINIO_OBJECT_LIMITS> = {}) => ({
			...MINIO_OBJECT_LIMITS,
			metadataBatchBytes: largest(),
			...extra,
		});

		it('restores a large bucket in bounded batches into the same catalog', async () => {
			const whole = await everything('example-bucket');
			expect(snapshots.restores).toEqual([[`${DATA}/example-bucket/**/xl.meta`]]);
			await reset(baseEntries(), batched({ metadataBatchIncludes: 3 }));
			expect(await everything('example-bucket')).toEqual(whole);
			expect(total()).toBeGreaterThan(largest());
			expect(snapshots.restores.length).toBeGreaterThan(1);
			for (const includes of snapshots.restores) expect(includes.length).toBeLessThanOrEqual(3);
			for (const call of snapshots.restored) expect(call.bytes).toBeLessThanOrEqual(largest());
			// Every xl.meta restored exactly once, nothing else.
			expect(snapshots.restored.flatMap(call => call.paths).sort()).toEqual(
				metadata()
					.map(([name]) => name)
					.sort()
			);
			const catalogs = path.join(root, 'catalogs');
			const [catalog] = await fsp.readdir(catalogs);
			expect(await fsp.readdir(path.join(catalogs, catalog))).toEqual(['catalog.sqlite']);
		});

		it('reports the batch being restored and needs free disk for one batch, not the whole bucket', async () => {
			const catalogs = path.join(root, 'catalogs');
			const statfs = fsp.statfs.bind(fsp);
			let free = largest() + MINIO_OBJECT_LIMITS.diskReserve;
			jest.spyOn(fsp, 'statfs').mockImplementation((async (target: string, options?: any) => {
				const value = await statfs(target, options);
				return path.resolve(String(target)) === catalogs
					? { ...value, bsize: 1, bavail: free }
					: value;
			}) as any);
			expect(total() + MINIO_OBJECT_LIMITS.diskReserve).toBeGreaterThan(free);
			await reset(baseEntries(), batched());
			let release!: () => void;
			const gate = new Promise<void>(resolve => (release = resolve));
			snapshots.beforeRestore = call => (call === 2 ? gate : undefined);
			const progress = await until(async () => {
				const page = await service.page('backup-01', bucket('example-bucket'));
				return page.status === 'indexing' && page.progress.batch === 2 ? page.progress : undefined;
			});
			expect(progress).toMatchObject({
				phase: 'metadata-restore',
				batch: 2,
				metadataFiles: 11,
				metadataBytes: total(),
			});
			expect(progress.batches).toBeGreaterThan(2);
			release();
			expect((await ready(bucket('example-bucket'))).counts.objects).toBe(11);

			// Less free disk than one batch: refused before anything is restored.
			free = largest() - 1 + MINIO_OBJECT_LIMITS.diskReserve;
			await reset(baseEntries(), batched());
			await expect(ready(bucket('example-bucket'))).rejects.toMatchObject({ statusCode: 507 });
			expect(snapshots.restores).toEqual([]);
		});

		it('splits a folder of many objects by name prefix, and restores one with unusual names whole', async () => {
			const entries = baseEntries();
			const meta = entries.get(`${DATA}/example-bucket/hello.txt/xl.meta`)!.data;
			const wide = `${DATA}/wide-bucket`;
			entries.set(wide, { ...dir(), path: wide });
			entries.set(`${wide}/uploads`, { ...dir(), path: '' });
			const names = Array.from(
				{ length: 24 },
				(_, i) => `${'0123456789abcdef'[i % 16]}${i.toString(16).padStart(2, '0')}.txt`
			);
			const add = (target: Map<string, FixtureEntry>, name: string) => {
				target.set(`${wide}/uploads/${name}`, { ...dir(), path: '' });
				target.set(`${wide}/uploads/${name}/xl.meta`, file(meta));
			};
			for (const name of names) add(entries, name);
			const limits = {
				...MINIO_OBJECT_LIMITS,
				metadataBatchBytes: meta.length * 4,
				metadataBatchIncludes: 8,
			};
			await reset(entries, limits);
			const query = { dataDir: DATA, bucket: 'wide-bucket', prefix: 'uploads/' };
			const page = await ready(query);
			expect(page.counts.objects).toBe(24);
			expect(page.items.map(item => item.key).sort()).toEqual(
				names.map(name => `uploads/${name}`).sort()
			);
			expect(snapshots.restores).toHaveLength(6);
			for (const include of snapshots.restores.flat())
				expect(include).toMatch(
					/^\/srv\/example-app\/minio\/wide-bucket\/uploads\/[0-9a-f]\*\/\*\*\/xl\.meta$/
				);
			for (const call of snapshots.restored)
				expect(call.bytes).toBeLessThanOrEqual(meta.length * 4);

			// A name starting with a glob character cannot be written into an include.
			const unusual = new Map(entries);
			add(unusual, '[draft].txt');
			await reset(unusual, limits);
			const whole = await ready(query);
			expect(whole.counts.objects).toBe(25);
			expect(whole.items.map(item => item.key)).toContain('uploads/[draft].txt');
			expect(snapshots.restores).toEqual([[`${wide}/uploads/**/xl.meta`]]);
		});

		it('fails when a later batch is incomplete and keeps nothing on disk', async () => {
			await reset(baseEntries(), batched());
			let skipped = false;
			snapshots.skipRestore = call => call === 2 && !skipped && (skipped = true);
			await expect(ready(bucket('example-bucket'))).rejects.toMatchObject({
				statusCode: 422,
				message: expect.stringMatching(/incomplete/),
			});
			expect(snapshots.restores).toHaveLength(2);
			expect(await fsp.readdir(path.join(root, 'catalogs'))).toEqual([]);
		});

		it('stops between batches when the listing is cancelled', async () => {
			await reset(baseEntries(), batched());
			let release!: () => void;
			const gate = new Promise<void>(resolve => (release = resolve));
			snapshots.beforeRestore = call => (call === 2 ? gate : undefined);
			await service.page('backup-01', bucket('example-bucket'));
			await until(async () => (snapshots.restores.length === 2 ? true : undefined));
			await service.close();
			release();
			const error = await until(() =>
				service.page('backup-01', bucket('example-bucket')).then(
					() => undefined,
					(reason: unknown) => reason as AppError
				)
			);
			expect(error).toMatchObject({ statusCode: 409, message: expect.stringMatching(/cancelled/) });
			expect(snapshots.restores).toHaveLength(2);
			await until(async () =>
				(await fsp.readdir(path.join(root, 'catalogs'))).length ? undefined : true
			);
		});

		describe('backups come first (docs/BACKUP_PRIORITY.md)', () => {
			let held: boolean;
			const priority = { held: jest.fn(async (..._backupIds: string[]) => held) };
			beforeEach(() => {
				held = false;
				priority.held.mockClear();
			});
			/** Blocks restore `call` until the session is aborted, like a running Restic restore. */
			const blockRestore = (call: number) => {
				snapshots.beforeRestore = number =>
					number === call
						? new Promise((_resolve, reject) =>
								snapshots.signal!.addEventListener('abort', () =>
									reject(Object.assign(new Error('restic was stopped'), { code: 'cancelled' }))
								)
							)
						: undefined;
			};
			const pausedAtSecondBatch = async () => {
				await reset(baseEntries(), batched({ metadataBatchIncludes: 3 }));
				service.setPriority(priority);
				held = false;
				blockRestore(2);
				expect((await service.page('backup-01', bucket('example-bucket'))).status).toBe('indexing');
				await until(async () => (snapshots.restores.length === 2 ? true : undefined));
				held = true;
				await service.enforce(priority);
				return until(async () => {
					const page = await service.page('backup-01', bucket('example-bucket'));
					return page.status === 'indexing' && page.progress.phase === 'backup-priority'
						? page.progress
						: undefined;
				});
			};

			it('does not start a list while a backup holds its storage server; Run now starts it', async () => {
				service.setPriority(priority);
				held = true;
				const page = await service.page('backup-01', bucket('example-bucket'));
				expect(page).toMatchObject({
					status: 'indexing',
					retryAfterMs: 5000,
					progress: { phase: 'backup-priority', batch: 0 },
				});
				expect(priority.held).toHaveBeenCalledWith('backup-01');
				expect(snapshots.restores).toEqual([]);
				expect(service.activity()).toEqual([]);
				// Run now starts it, and a backup no longer pauses it.
				await service.page('backup-01', bucket('example-bucket', { runNow: true }));
				expect(service.activity()).toMatchObject([{ bucket: 'example-bucket', runNow: true }]);
				await service.enforce(priority);
				expect((await ready(bucket('example-bucket'))).counts.objects).toBe(11);
				expect(snapshots.restores).toHaveLength(1);
			});

			it('pauses at a batch for a backup, keeps the batches read and resumes once it ends', async () => {
				const whole = await everything('example-bucket');
				const progress = await pausedAtSecondBatch();
				expect(progress.batch).toBe(2);
				expect(progress.batches).toBeGreaterThan(2);
				const [activity] = service.activity();
				expect(activity).toMatchObject({
					backupId: 'backup-01',
					bucket: 'example-bucket',
					state: 'paused',
					phase: 'backup-priority',
					runNow: false,
				});
				expect(activity.id).toMatch(/^[0-9a-f-]{36}$/);
				// While held, polls and ticks never restart it.
				await service.enforce(priority);
				await service.page('backup-01', bucket('example-bucket'));
				expect(snapshots.restores).toHaveLength(2);
				// Nothing of the stopped batch stays in the workspace.
				const [catalog] = await fsp.readdir(path.join(root, 'catalogs'));
				expect(await fsp.readdir(path.join(root, 'catalogs', catalog, 'metadata'))).toEqual([]);

				held = false;
				snapshots.beforeRestore = undefined;
				await service.enforce(priority);
				expect(await everything('example-bucket')).toEqual(whole);
				// Only the paused batch was restored again; the first one was kept.
				const batches = progress.batches!;
				expect(snapshots.restores).toHaveLength(batches + 1);
				expect(snapshots.restores[2]).toEqual(snapshots.restores[1]);
				expect(snapshots.restores.slice(2)).not.toContainEqual(snapshots.restores[0]);
			});

			it('lets a paused list run now, or stops it, from the activity list', async () => {
				await pausedAtSecondBatch();
				const [paused] = service.activity();
				expect(service.act('another-id', 'run-now')).toBe(false);
				snapshots.beforeRestore = undefined;
				expect(service.act(paused.id, 'run-now')).toBe(true);
				// Still held, but Run now keeps it running.
				await service.enforce(priority);
				expect((await ready(bucket('example-bucket'))).counts.objects).toBe(11);
				expect(service.activity()).toEqual([]);

				await pausedAtSecondBatch();
				const [again] = service.activity();
				expect(service.act(again.id, 'stop')).toBe(true);
				await expect(ready(bucket('example-bucket'))).rejects.toMatchObject({
					statusCode: 409,
					message: 'The MinIO object list was cancelled.',
				});
				await until(async () =>
					(await fsp.readdir(path.join(root, 'catalogs'))).length ? undefined : true
				);
				expect(service.act(again.id, 'stop')).toBe(false);
			}, 30_000);

			it('pauses for a backup when asked through the data folders and object list with Run now', async () => {
				await reset(baseEntries(), batched({ metadataBatchIncludes: 3 }));
				service.setPriority(priority);
				held = true;
				// A held snapshot index is reported as waiting for the backup, not as indexing.
				const index = jest
					.spyOn(snapshots, 'snapshotIndexStatus')
					.mockResolvedValueOnce({
						status: 'indexing',
						snapshotId: SNAPSHOT,
						entries: 0,
						elapsedMs: 0,
						held: true,
					})
					.mockResolvedValueOnce({
						status: 'indexing',
						snapshotId: SNAPSHOT,
						entries: 0,
						elapsedMs: 0,
						held: true,
					});
				expect(await service.dataDirectories('backup-01', false, undefined, true)).toEqual({
					status: 'indexing',
					retryAfterMs: 5000,
					entries: 0,
					elapsedMs: 0,
					held: true,
				});
				expect(index).toHaveBeenLastCalledWith('backup-01', false, true);
				expect(await service.page('backup-01', bucket('example-bucket'))).toMatchObject({
					status: 'indexing',
					progress: { phase: 'backup-priority' },
				});
				expect(index).toHaveBeenLastCalledWith('backup-01', false, undefined);
				expect(snapshots.restores).toEqual([]);
			});
		});
	});
});
