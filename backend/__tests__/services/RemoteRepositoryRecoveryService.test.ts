import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import Cryptr from 'cryptr';
import crypto from 'crypto';
import { Writable } from 'stream';
import { pipeline } from 'stream/promises';
import tar from 'tar-stream';
import { planLogger } from '../../src/utils/logger';
import {
	RemoteRepositoryRecoveryService,
	indexingRetryAfterMs,
} from '../../src/services/RemoteRepositoryRecoveryService';
import { ManagedRepositoryAccessError } from '../../src/utils/restic/ManagedSftpRepositorySession';
import { SnapshotIndexError } from '../../src/utils/restic/ManagedSnapshotIndex';
import type {
	ManagedRepositorySession,
	ManagedSftpAccess,
} from '../../src/utils/restic/ManagedSftpRepositorySession';
import type { RestoreConfig } from '../../src/types/restores';

jest.mock('../../src/utils/logger', () => ({
	initializeLogger: jest.fn(),
	planLogger: jest.fn(() => ({ warn: jest.fn(), info: jest.fn() })),
}));

const secret = 'synthetic-recovery-encryption-key';
const password = 'synthetic-repository-password';
const snapshotId = 'a'.repeat(64);
const config: RestoreConfig = {
	target: '',
	overwrite: 'never',
	includes: [],
	excludes: [],
	delete: false,
};
const nodes = [
	{ path: '/srv', type: 'dir', size: 0 },
	{ path: '/srv/example-app', type: 'dir', size: 0 },
	{ path: '/srv/example-app/index.txt', type: 'file', size: 7 },
	{ path: '/srv/example-app/nested', type: 'dir', size: 0 },
	{ path: '/srv/example-app/nested/data.txt', type: 'file', size: 5 },
].map(file => ({
	...file,
	struct_type: 'node',
	name: path.posix.basename(file.path),
	mtime: '2026-01-01T00:00:00Z',
	mode: 0o644,
}));

describe('Phase 4 remote managed repository recovery', () => {
	let scratch: string;
	let staging: string;
	let service: RemoteRepositoryRecoveryService;
	let backup: any;
	let plan: any;
	let repository: any;
	let stores: any;
	let session: jest.Mocked<ManagedRepositorySession>;
	let options: jest.Mock;
	let withSession: jest.Mock;
	let rows: Map<string, any>;
	let archiveNodes: Map<string, any[]>;

	beforeEach(async () => {
		scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'managed-recovery-test-'));
		staging = path.join(scratch, 'managed-remote-restores');
		backup = {
			id: 'backup-01',
			planId: 'plan-01',
			storageId: 'storage-01',
			storagePath: 'application',
			sourceId: 'app-01',
			sourceType: 'device',
			method: 'backup',
			status: 'completed',
			success: true,
			inProgress: false,
			completionStats: { snapshot_id: snapshotId },
		};
		plan = {
			id: 'plan-01',
			sourceId: 'app-01',
			sourceType: 'device',
			method: 'backup',
			storageId: 'storage-01',
			storagePath: 'application',
		};
		repository = {
			id: 'remote-repo-01',
			planId: 'plan-01',
			agentId: 'agent-01',
			storageId: 'storage-01',
			storagePath: 'application',
			initializedAt: new Date(),
			encryptedPassword: new Cryptr(secret).encrypt(password),
		};
		rows = new Map();
		archiveNodes = new Map();
		stores = {
			agents: {
				getAgentById: jest.fn(async id =>
					id === 'agent-01'
						? { agentId: 'agent-01', deviceId: 'app-01', lastSeen: new Date('2020-01-01') }
						: null
				),
			},
			backups: { getById: jest.fn(async () => backup) },
			plans: { getById: jest.fn(async () => plan) },
			repositories: { getByPlanId: jest.fn(async () => repository) },
			restores: {
				isRestoreRunning: jest.fn(async () => false),
				create: jest.fn(async row => {
					rows.set(row.id, row);
					return row;
				}),
				update: jest.fn(async (id, changes) => {
					const row = { ...rows.get(id), ...changes };
					rows.set(id, row);
					return row;
				}),
			},
		};
		options = jest.fn(async () => ({
			host: '192.0.2.10',
			user: 'fixture-user',
			pass: 'synthetic-sftp-password',
			port: '22',
		}));
		session = {
			archive: jest.fn(async (id, destination) => {
				const pack = tar.pack();
				const done = pipeline(pack, destination, { end: false });
				void done.catch(() => undefined);
				try {
					for (const file of archiveNodes.get(id) || nodes) {
						if (!['file', 'dir', 'symlink'].includes(file.type)) continue;
						const header: tar.Headers = {
							name: file.path.slice(1),
							type: file.type === 'dir' ? 'directory' : file.type,
							size: file.type === 'file' ? file.size : 0,
							mode: 0o644,
							mtime: new Date(file.mtime),
							...(file.type === 'symlink'
								? { linkname: '/outside-fixture/unsupported-target' }
								: {}),
						};
						await new Promise<void>((resolve, reject) =>
							pack
								.entry(header, Buffer.alloc(header.size || 0), error =>
									error ? reject(error) : resolve()
								)
								.on('error', () => undefined)
						);
					}
					pack.finalize();
					await done;
				} catch (error) {
					pack.destroy(error as Error);
					await done.catch(() => undefined);
					throw error;
				}
			}),
			snapshot: jest.fn(async () => ({
				id: snapshotId,
				tags: ['pluton-plan-plan-01', 'pluton-backup-backup-01'],
				paths: ['/srv/example-app'],
			})),
			files: jest.fn(async () => nodes as any),
			streamFiles: jest.fn(async (id, consume) => {
				// Restic emits the basename with each logical path.
				for (const node of await session.files(id))
					await consume({ ...node, name: path.posix.basename(node.path) });
			}),
			restore: jest.fn(async (_, includes, target) => {
				const files = nodes.filter(
					file =>
						file.type === 'file' &&
						(!includes.length ||
							includes.some(
								include => file.path === include || file.path.startsWith(`${include}/`)
							))
				);
				for (const file of files) {
					const restored = path.join(target, file.path.slice(1));
					await fs.mkdir(path.dirname(restored), { recursive: true, mode: 0o700 });
					await fs.writeFile(restored, Buffer.alloc(file.size), { mode: 0o600 });
				}
				return {
					files_restored: files.length + 5,
					bytes_restored: files.reduce((sum, file) => sum + file.size, 0),
				};
			}),
		};
		withSession = jest.fn(
			async (
				_: ManagedSftpAccess,
				callback: (session: ManagedRepositorySession) => Promise<unknown>,
				signal?: AbortSignal
			) => {
				if (signal?.aborted) throw new ManagedRepositoryAccessError('cancelled');
				return callback({
					...session,
					streamFiles: async (id, consume) => {
						const listed: any[] = [];
						archiveNodes.set(id, listed);
						await session.streamFiles(id, async node => {
							listed.push(node);
							await consume(node);
						});
					},
				});
			}
		);
		service = new RemoteRepositoryRecoveryService(
			stores.repositories,
			stores.backups,
			stores.plans,
			stores.restores,
			{ getSftpRecoveryOptions: options },
			stores.agents,
			{ withSession },
			secret,
			staging
		);
	});

	const preparationIds = new Map<string, string>();
	it('selected file uses the exact owned snapshot and no staging restore or full-export admission', async () => {
		session.dump = jest.fn(async (_id, _selected, sink) => {
			sink.write(Buffer.from('fixture'));
		});
		const chunks: Buffer[] = [];
		const output = new Writable({
			write(chunk, _encoding, done) {
				chunks.push(Buffer.from(chunk));
				done();
			},
		});
		const headers = jest.fn();
		await service.downloadItem(
			'backup-01',
			'/srv/example-app/index.txt',
			output,
			new AbortController().signal,
			headers
		);
		expect(Buffer.concat(chunks).toString()).toBe('fixture');
		expect(session.dump).toHaveBeenCalledWith(
			snapshotId,
			'/srv/example-app/index.txt',
			expect.any(Writable)
		);
		expect(session.restore).not.toHaveBeenCalled();
		expect(session.archive).not.toHaveBeenCalled();
		expect(stores.restores.create).not.toHaveBeenCalled();
		expect(headers).toHaveBeenCalledWith(expect.objectContaining({ length: 7 }));
		output.end();
	});

	it('reports the snapshot index without waiting for it, then reads exact files and filtered restores', async () => {
		const first = await service.snapshotIndexStatus('backup-01');
		expect(first).toMatchObject({ status: 'indexing', snapshotId });
		let state = first;
		for (let attempt = 0; attempt < 200 && state.status !== 'ready'; attempt++) {
			await new Promise(resolve => setTimeout(resolve, 5));
			state = await service.snapshotIndexStatus('backup-01');
		}
		expect(state).toEqual({ status: 'ready', snapshotId });

		session.dump = jest.fn(async (_id, selected, sink) => {
			sink.write(Buffer.from(selected.endsWith('index.txt') ? 'fixture' : 'too long for five'));
		});
		const target = path.join(scratch, 'filtered');
		await fs.mkdir(target);
		const chunks: Buffer[] = [];
		const output = new Writable({
			write(chunk, _encoding, done) {
				chunks.push(Buffer.from(chunk));
				done();
			},
		});
		const result = await service.withSnapshotFiles(
			'backup-01',
			async files => {
				expect(files.snapshotId).toBe(snapshotId);
				await files.readFile('/srv/example-app/index.txt', output);
				await expect(files.readFile('/srv/example-app/nested/data.txt', output)).rejects.toMatchObject({
					reason: 'archive-entry-mismatch',
				});
				await expect(files.readFile('/srv/example-app/nested', output)).rejects.toMatchObject({ statusCode: 404 });
				await expect(files.readFile('/srv/example-app/../etc', output)).rejects.toMatchObject({ statusCode: 400 });
				for (const include of [
					'/srv/*/x',
					'/srv/[a]/x',
					'/srv/**/a/**/b',
					'srv/**/xl.meta',
					'/srv/a\\b',
					// The name-prefix form needs a literal prefix and nothing else.
					'/srv/*/**/xl.meta',
					'/srv/a**/**/xl.meta',
					'/srv/a*/xl.meta',
					'/srv/a*/b/**/xl.meta',
					'/srv/a?*/**/xl.meta',
					'/srv/a\u0001*/**/xl.meta',
					'/srv/../a*/**/xl.meta',
					'/srv/a*/**/../xl.meta',
				])
					await expect(files.restoreFiles([include], target)).rejects.toMatchObject({ statusCode: 400 });
				await fs.writeFile(path.join(target, 'left-over'), 'x');
				await expect(files.restoreFiles(['/srv/example-app/**/xl.meta'], target)).rejects.toMatchObject({
					statusCode: 409,
				});
				await fs.rm(path.join(target, 'left-over'));
				const prefixed = path.join(scratch, 'prefixed');
				await fs.mkdir(prefixed);
				const selected = [
					'/srv/example-app/a1*/**/xl.meta',
					// Object keys may start with a dot; `.*` selects names that start with one.
					'/srv/example-app/.*/**/xl.meta',
					'/srv/example-app/nested/xl.meta',
				];
				await files.restoreFiles(selected, prefixed);
				return files.restoreFiles(['/srv/example-app/**/xl.meta'], target);
			},
			new AbortController().signal
		);
		expect(Buffer.concat(chunks).toString()).toBe('fixture');
		expect(session.restore).toHaveBeenCalledTimes(2);
		expect(session.restore).toHaveBeenNthCalledWith(
			1,
			snapshotId,
			['/srv/example-app/a1*/**/xl.meta', '/srv/example-app/.*/**/xl.meta', '/srv/example-app/nested/xl.meta'],
			path.join(scratch, 'prefixed')
		);
		expect(session.restore).toHaveBeenLastCalledWith(snapshotId, ['/srv/example-app/**/xl.meta'], target);
		expect(result).toBeDefined();
		output.end();
	});

	const large = (stats: Record<string, unknown> = {}) => ({
		snapshot_id: snapshotId,
		total_files_processed: 99_000,
		dirs_new: 400,
		dirs_changed: 100,
		dirs_unmodified: 600,
		...stats,
	});
	it('prepares a large latest snapshot in the background as the same index Browse opens', async () => {
		backup.completionStats = large();
		(stores.backups as any).completedNear = jest.fn(async () => [backup]);
		const admission = await service.prepareSnapshotIndex('backup-01');
		expect(admission).toMatchObject({ status: 'started', key: expect.stringMatching(/^[a-f0-9]{64}$/) });
		await expect((admission as any).result).resolves.toBe('ready');
		const listings = session.files.mock.calls.length;
		expect(listings).toBe(1);
		// Browse finds the prepared index and lists nothing again.
		await expect(service.snapshotIndexStatus('backup-01')).resolves.toEqual({
			status: 'ready',
			snapshotId,
		});
		expect(session.files.mock.calls.length).toBe(listings);
		await expect(service.preemptPreparedIndex((admission as any).key)).resolves.toBe(false);
	});

	it('skips small, unrecorded, superseded and unrecoverable backups without listing them', async () => {
		(stores.backups as any).completedNear = jest.fn(async () => [backup]);
		backup.completionStats = large({ total_files_processed: 98_899 });
		await expect(service.prepareSnapshotIndex('backup-01')).resolves.toEqual({
			status: 'skipped',
			reason: 'small',
		});
		backup.completionStats = { snapshot_id: snapshotId, total_files_processed: 'many' };
		await expect(service.prepareSnapshotIndex('backup-01')).resolves.toEqual({
			status: 'skipped',
			reason: 'unrecorded',
		});
		backup.completionStats = large();
		(stores.backups as any).completedNear = jest.fn(async () => [{ ...backup, id: 'backup-02' }]);
		await expect(service.prepareSnapshotIndex('backup-01')).resolves.toEqual({
			status: 'skipped',
			reason: 'superseded',
		});
		backup.status = 'failed';
		await expect(service.prepareSnapshotIndex('backup-01')).resolves.toEqual({
			status: 'skipped',
			reason: 'not-recoverable',
		});
		expect(withSession).not.toHaveBeenCalled();
	});

	it('maps a refused preparation to retry-later or failed without detail', async () => {
		backup.completionStats = large();
		(stores.backups as any).completedNear = jest.fn(async () => [backup]);
		const prepare = jest.spyOn((service as any).indexes, 'prepare');
		prepare.mockRejectedValueOnce(new SnapshotIndexError('index-resource-limit', 'build-busy'));
		await expect(service.prepareSnapshotIndex('backup-01')).resolves.toEqual({ status: 'busy' });
		prepare.mockRejectedValueOnce(new SnapshotIndexError('index-resource-limit', 'cache-active'));
		await expect(service.prepareSnapshotIndex('backup-01')).resolves.toEqual({ status: 'busy' });
		prepare.mockRejectedValueOnce(new SnapshotIndexError('index-resource-limit', 'disk-capacity'));
		await expect(service.prepareSnapshotIndex('backup-01')).resolves.toEqual({ status: 'failed' });
	});

	it("releases the plan's previous prepared index once a newer snapshot is ready", async () => {
		const newerId = 'b'.repeat(64);
		const newer = { ...backup, id: 'backup-02', completionStats: large({ snapshot_id: newerId }) };
		backup.completionStats = large();
		stores.backups.getById = jest.fn(async (id: string) => (id === 'backup-02' ? newer : backup));
		session.snapshot = jest.fn(async (id: string) => ({
			id,
			tags: ['pluton-plan-plan-01', id === newerId ? 'pluton-backup-backup-02' : 'pluton-backup-backup-01'],
			paths: ['/srv/example-app'],
		}));
		(stores.backups as any).completedNear = jest.fn(async () => [backup]);
		const first = (await service.prepareSnapshotIndex('backup-01')) as any;
		await expect(first.result).resolves.toBe('ready');
		(stores.backups as any).completedNear = jest.fn(async () => [newer]);
		const second = (await service.prepareSnapshotIndex('backup-02')) as any;
		await expect(second.result).resolves.toBe('ready');
		expect(second.key).not.toBe(first.key);
		expect((service as any).indexes.status(first.key)).toBe('missing');
		expect((service as any).indexes.status(second.key)).toBe('ready');
	});

	it('selected download HEAD reads no contents and admission remains bounded until live transfers release', async () => {
		const outputs = Array.from(
			{ length: 4 },
			() =>
				new Writable({
					write(_chunk, _encoding, done) {
						done();
					},
				})
		);
		const signal = new AbortController().signal;
		session.dump = jest.fn();
		await service.downloadItem(
			'backup-01',
			'/srv/example-app/index.txt',
			outputs[0],
			signal,
			() => {},
			true
		);
		expect(session.dump).not.toHaveBeenCalled();
		let release!: () => void;
		const hold = new Promise<void>(resolve => {
			release = resolve;
		});
		let started = 0;
		session.dump.mockImplementation(async (_id, _selected, sink) => {
			started++;
			await hold;
			sink.write(Buffer.from('fixture'));
		});
		const pending = [1, 2].map(i =>
			service.downloadItem('backup-01', '/srv/example-app/index.txt', outputs[i], signal, () => {})
		);
		try {
			const deadline = Date.now() + 5000;
			while (started !== 2) {
				if (Date.now() > deadline) throw new Error('Selected downloads did not enter streaming.');
				await new Promise<void>(resolve => setImmediate(resolve));
			}
			await expect(
				service.downloadItem(
					'backup-01',
					'/srv/example-app/index.txt',
					outputs[3],
					signal,
					() => {}
				)
			).rejects.toMatchObject({ statusCode: 429 });
			expect(session.dump).toHaveBeenCalledTimes(2);
		} finally {
			release();
			await Promise.all(pending);
			for (const output of outputs) output.end();
		}
	});
	it.each(['foreign-plan', 'changed-storage', 'failed-backup', 'wrong-snapshot'])(
		'selected download refuses changed authority before contents: %s',
		async mismatch => {
			session.dump = jest.fn();
			if (mismatch === 'foreign-plan') repository.planId = 'another-plan';
			if (mismatch === 'changed-storage') backup.storageId = 'another-storage';
			if (mismatch === 'failed-backup') backup.success = false;
			if (mismatch === 'wrong-snapshot')
				session.snapshot.mockResolvedValue({ id: 'b'.repeat(64), tags: [] } as any);
			const output = new Writable({
				write(_chunk, _encoding, done) {
					done();
				},
			});
			const headers = jest.fn();
			await expect(
				service.downloadItem(
					'backup-01',
					'/srv/example-app/index.txt',
					output,
					new AbortController().signal,
					headers
				)
			).rejects.toBeDefined();
			expect(session.dump).not.toHaveBeenCalled();
			expect(headers).not.toHaveBeenCalled();
			output.end();
		}
	);

	it('missing previous identities/source scope remain Not compared and cross-plan predecessor injection is refused before session access', async () => {
		stores.backups.comparisonCandidates = jest.fn(async () => []);
		expect((await service.comparison('backup-01', 'status')).state).toBe('unavailable');
		stores.backups.comparisonCandidates.mockResolvedValue([
			{ ...backup, id: 'backup-old', completionStats: { snapshot_id: 'b'.repeat(64) } },
		]);
		expect((await service.comparison('backup-01', 'status')).state).toBe('unavailable');
		backup.completionStats.sourcePaths = ['/srv/example-app'];
		const foreign = {
			...backup,
			id: 'backup-old',
			planId: 'foreign-plan',
			completionStats: { snapshot_id: 'b'.repeat(64), sourcePaths: ['/srv/example-app'] },
		};
		stores.backups.comparisonCandidates.mockResolvedValue([foreign]);
		stores.backups.getById.mockImplementation(async (id: string) =>
			id === 'backup-old' ? foreign : backup
		);
		await expect(service.comparison('backup-01', 'start')).rejects.toBeDefined();
		expect(withSession).not.toHaveBeenCalled();
		expect(session.archive).not.toHaveBeenCalled();
	});
	it('an explicitly retried durable export rebuilds a failed index and streams only its verified snapshot', async () => {
		const binding = await service.exportBindingFor('backup-01', 'full'),
			signal = new AbortController().signal;
		session.streamFiles.mockRejectedValueOnce(
			new ManagedRepositoryAccessError('repository-unavailable')
		);
		await expect(
			service.withVerifiedExport(binding, signal, async () => undefined)
		).rejects.toMatchObject({ code: 'repository-unavailable' });
		await service.withVerifiedExport(binding, signal, async descriptor => {
			let bytes = 0;
			const hash = crypto.createHash('sha256');
			const output = new Writable({
				write(chunk, _encoding, done) {
					bytes += chunk.length;
					hash.update(chunk);
					done();
				},
			});
			await descriptor.streamTo(output, signal, () => {});
			expect(bytes).toBe(descriptor.export.archiveBytes);
			expect(hash.digest('hex')).toBe(descriptor.export.archiveSha256);
			expect(descriptor.export.binding.snapshotId).toBe(snapshotId);
		});
		expect(session.streamFiles).toHaveBeenCalledTimes(2);
		expect(session.archive).toHaveBeenCalledTimes(2);
	});
	it('a durable export refuses a changed full snapshot binding before repository access', async () => {
		const binding = await service.exportBindingFor('backup-01', 'full');
		backup.completionStats.snapshot_id = 'b'.repeat(64);
		await expect(
			service.withVerifiedExport(binding, new AbortController().signal, async () => undefined)
		).rejects.toMatchObject({ reason: 'binding-changed' });
		expect(session.archive).not.toHaveBeenCalled();
		expect(session.streamFiles).not.toHaveBeenCalled();
	});
	async function prepareReady(id: string, replica?: string, signal?: AbortSignal) {
		const result = await service.prepareDownload(id, replica, signal);
		preparationIds.set(id, result.preparation.id);
		const deadline = Date.now() + 30_000;
		for (;;) {
			const state = await service.downloadPreparation(id, result.preparation.id);
			if (state.state === 'ready') return { streaming: true };
			if (state.state === 'failed')
				throw Object.assign(new Error(state.error), state, { statusCode: state.failureStatus });
			if (['cancelled', 'expired'].includes(state.state)) throw new Error(state.state);
			expect(Date.now()).toBeLessThan(deadline);
			await new Promise<void>(resolve => setImmediate(resolve));
		}
	}

	async function finish(id: string) {
		await (service as any).jobs.get(id)?.done;
	}
	const posixIt = process.platform === 'win32' ? it.skip : it;
	const encodeHeader = require('tar-stream/headers').encode;
	function tarEntry(name: string, type: string, payload = Buffer.alloc(0), linkname = '') {
		const header = encodeHeader({
			name,
			type,
			size: payload.length,
			mode: 0o644,
			uid: 0,
			gid: 0,
			mtime: new Date('2026-01-01T00:00:00Z'),
			linkname,
		});
		return Buffer.concat([header, payload, Buffer.alloc((512 - (payload.length % 512)) % 512)]);
	}
	/** One PAX record holding raw bytes, as Restic 0.19.1 writes an xattr value. */
	function paxRecord(key: string, value: Buffer) {
		const record = Buffer.concat([Buffer.from(` ${key}=`), value, Buffer.from('\n')]);
		let length = record.length + 1;
		while (String(length).length + record.length !== length)
			length = String(length).length + record.length;
		return Buffer.concat([Buffer.from(String(length)), record]);
	}
	/** A snapshot with a relative link and an SELinux label (NUL-terminated), which
	 * no archive can carry exactly; `restore` writes the link to `linkTarget`. */
	function labelledSnapshotWithLink(linkTarget = 'index.txt') {
		const link = {
			...nodes[2],
			path: '/srv/example-app/link',
			name: 'link',
			type: 'symlink',
			size: 0,
		};
		const listed = [...nodes, link];
		session.files.mockResolvedValue(listed as any);
		const label = paxRecord(
			'SCHILY.xattr.security.selinux',
			Buffer.from('system_u:object_r:container_file_t:s0\0')
		);
		session.archive.mockImplementation(async (_id, destination) => {
			const parts: Buffer[] = [];
			for (const file of listed) {
				if (file.path === '/srv/example-app/index.txt')
					parts.push(tarEntry('srv/example-app/PaxHeaders.0/index.txt', 'pax-header', label));
				parts.push(
					tarEntry(
						file.path.slice(1),
						file.type === 'dir' ? 'directory' : file.type,
						Buffer.alloc(file.type === 'file' ? file.size : 0),
						file.type === 'symlink' ? 'index.txt' : ''
					)
				);
			}
			parts.push(Buffer.alloc(1024));
			await new Promise<void>((resolve, reject) =>
				destination.write(Buffer.concat(parts), error => (error ? reject(error) : resolve()))
			);
		});
		const restoreFiles = session.restore.getMockImplementation()!;
		session.restore.mockImplementation(async (id, includes, target) => {
			const result = await restoreFiles(id, includes, target);
			await fs.symlink(linkTarget, path.join(target, 'srv/example-app/link'));
			return result;
		});
	}
	it('admits and deduplicates a slow job, polls without SFTP, and survives the creating client disconnect', async () => {
		let release!: () => void;
		const original = session.streamFiles.getMockImplementation()!;
		session.streamFiles.mockImplementationOnce(async (...args) => {
			await new Promise<void>(resolve => {
				release = resolve;
			});
			return original(...args);
		});
		const client = new AbortController();
		const accepted = await service.prepareDownload('backup-01', undefined, client.signal);
		expect(accepted.preparation.state).toBe('queued');
		expect(withSession).not.toHaveBeenCalled();
		client.abort();
		while (!release) await new Promise<void>(resolve => setImmediate(resolve));
		const calls = withSession.mock.calls.length;
		for (let n = 0; n < 5; n++) {
			expect((await service.prepareDownload('backup-01')).preparation.id).toBe(
				accepted.preparation.id
			);
			expect((await service.downloadPreparation('backup-01', accepted.preparation.id)).state).toBe(
				'indexing'
			);
		}
		expect(withSession).toHaveBeenCalledTimes(calls);
		release();
		await prepareReady('backup-01');
		expect(session.streamFiles).toHaveBeenCalledTimes(1);
	});
	it('cancels an owned preparation and never authorizes its download', async () => {
		const accepted = await service.prepareDownload('backup-01');
		expect(
			(await service.downloadPreparation('backup-01', accepted.preparation.id, true)).state
		).toBe('cancelled');
		await expect(service.download('backup-01', accepted.preparation.id)).rejects.toMatchObject({
			statusCode: 409,
		});
		expect(withSession).not.toHaveBeenCalled();
	});
	it('reconciles a restart during indexing as expired without trusting a partial index', async () => {
		let entered!: () => void;
		const building = new Promise<void>(resolve => {
			entered = resolve;
		});
		withSession.mockImplementationOnce(async (_access, consume, signal) => {
			session.streamFiles.mockImplementationOnce(async () => {
				entered();
				await new Promise<void>(resolve =>
					signal.addEventListener('abort', () => resolve(), { once: true })
				);
			});
			return consume(session);
		});
		const accepted = await service.prepareDownload('backup-01');
		await building;
		await service.close();
		service = new RemoteRepositoryRecoveryService(
			stores.repositories,
			stores.backups,
			stores.plans,
			stores.restores,
			{ getSftpRecoveryOptions: options },
			stores.agents,
			{ withSession },
			secret,
			staging
		);
		const sessionsBeforeStatus = withSession.mock.calls.length;
		expect((await service.downloadPreparation('backup-01', accepted.preparation.id)).state).toBe(
			'expired'
		);
		await expect(service.download('backup-01', accepted.preparation.id)).rejects.toMatchObject({
			statusCode: 409,
		});
		expect(withSession).toHaveBeenCalledTimes(sessionsBeforeStatus);
	});
	it('preparation cannot fail because sanitized timing telemetry is unavailable', async () => {
		const logger = planLogger as jest.Mock;
		const original = logger.getMockImplementation();
		logger.mockImplementation(() => {
			throw new Error('logger unavailable');
		});
		try {
			await expect(prepareReady('backup-01')).resolves.toEqual({ streaming: true });
		} finally {
			logger.mockImplementation(original!);
		}
	});
	it('expires a ready job after LRU eviction and GET cannot rebuild the index', async () => {
		session.snapshot.mockResolvedValue({
			id: snapshotId,
			tags: [
				'pluton-plan-plan-01',
				...['backup-01', 'backup-02', 'backup-03'].map(id => `pluton-backup-${id}`),
			],
			paths: ['/srv/example-app'],
		});
		await prepareReady('backup-01');
		const oldId = preparationIds.get('backup-01')!;
		const descriptor = await service.download('backup-01', oldId);
		await prepareReady('backup-02');
		await prepareReady('backup-03');
		const verifiedArchives = session.archive.mock.calls.length;
		expect((await service.downloadPreparation('backup-01', oldId)).state).toBe('expired');
		await expect(service.download('backup-01', oldId)).rejects.toMatchObject({ statusCode: 409 });
		expect(session.streamFiles).toHaveBeenCalledTimes(3);
		const destination = new Writable({
			write(_chunk, _encoding, done) {
				done();
			},
		});
		const ready = jest.fn();
		await expect(
			descriptor.streamTo(destination, new AbortController().signal, ready)
		).rejects.toMatchObject({ statusCode: 409 });
		expect(ready).not.toHaveBeenCalled();
		expect(session.archive).toHaveBeenCalledTimes(verifiedArchives);
		expect(session.streamFiles).toHaveBeenCalledTimes(3);
		destination.destroy();
		const next = await service.prepareDownload('backup-01');
		expect(next.preparation.id).not.toBe(oldId);
	});
	it('ready preparation and index expiration fail promptly without extending TTL through status polls', async () => {
		await prepareReady('backup-01');
		const id = preparationIds.get('backup-01')!;
		const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 16 * 60_000);
		try {
			expect((await service.downloadPreparation('backup-01', id)).state).toBe('expired');
			await expect(service.download('backup-01', id)).rejects.toMatchObject({ statusCode: 409 });
			expect(session.streamFiles).toHaveBeenCalledTimes(1);
		} finally {
			clock.mockRestore();
		}
	});
	afterEach(async () => {
		for (const job of (service as any).jobs.values()) {
			job.controller.abort();
			await job.done;
		}
		await service.close();
		await fs.rm(scratch, { recursive: true, force: true });
	});
	it.each(['mariadb', 'postgresql', 'mysql'])(
		'resolves %s from the authenticated exact-snapshot receipt, not filename',
		async engine => {
			const entry = {
				databaseId: 'db_example',
				engine,
				database: 'example_db',
				path: '/pluton/database/same-name.sql',
				bytes: 10,
				sha256: 'b'.repeat(64),
			};
			backup.completionStats.lifecycle = { databases: [entry] };
			session.files.mockResolvedValue([
				...nodes,
				{ ...nodes[2], path: entry.path, size: entry.bytes },
			] as any);
			const result = await service.testMetadata(backup.id, plan.id, snapshotId);
			expect(result.databases[0]).toMatchObject(entry);
			expect(session.restore).not.toHaveBeenCalled();
			expect(JSON.stringify(result)).not.toContain(password);
			expect(result.repositoryId).toBe(repository.id);
		}
	);
	it('refuses missing, duplicate, unknown-engine or path/size-mismatched database metadata', async () => {
		const entry: any = {
			databaseId: 'db_example',
			engine: 'mariadb',
			database: 'example_db',
			path: '/pluton/database/example.sql',
			bytes: 10,
			sha256: 'b'.repeat(64),
		};
		session.files.mockResolvedValue([...nodes, { ...nodes[2], path: entry.path, size: 10 }] as any);
		for (const values of [
			[],
			[entry, entry],
			[{ ...entry, engine: 'unknown' }],
			[{ ...entry, bytes: 11 }],
			[{ ...entry, path: '/pluton/database/other.sql' }],
			[{ ...entry, sha256: 'invalid' }],
		]) {
			backup.completionStats.lifecycle = { databases: values };
			await expect(service.testMetadata(backup.id, plan.id, snapshotId)).rejects.toThrow(
				'database-metadata-incomplete'
			);
		}
	});
	it('persistent restore stages only the selected receipt-proven SQL from the exact repository/snapshot', async () => {
		const entry = {
			databaseId: 'db_example',
			engine: 'mariadb',
			database: 'example_db',
			path: '/pluton/database/db_example.sql',
			bytes: 10,
			sha256: 'c'.repeat(64),
		};
		backup.completionStats.lifecycle = { databases: [entry] };
		session.files.mockResolvedValue([...nodes, { ...nodes[2], path: entry.path, size: 10 }] as any);
		session.restore.mockImplementation(async (_snapshot, includes, target) => {
			expect(includes).toEqual([entry.path]);
			await fs.mkdir(path.join(target, 'pluton/database'), { recursive: true });
			await fs.writeFile(path.join(target, 'pluton/database/db_example.sql'), '0123456789');
			return { files_restored: 1, bytes_restored: 10 };
		});
		const target = path.join(scratch, 'persistent-sql');
		await fs.mkdir(target);
		const binding = {
			backupId: backup.id,
			planId: plan.id,
			repositoryId: repository.id,
			snapshotId,
			databaseId: entry.databaseId,
			sha256: entry.sha256,
		};
		await expect(
			service.databaseRestoreArtifact(binding, target, new AbortController().signal, jest.fn())
		).resolves.toMatchObject(entry);
		expect(session.restore).toHaveBeenCalledWith(snapshotId, [entry.path], target);
		expect(stores.restores.create).not.toHaveBeenCalled();
		for (const patch of [
			{ repositoryId: 'foreign-repo' },
			{ snapshotId: 'd'.repeat(64) },
			{ databaseId: 'db_other' },
			{ sha256: 'e'.repeat(64) },
		])
			await expect(
				service.databaseRestoreArtifact(
					{ ...binding, ...patch },
					target,
					new AbortController().signal,
					jest.fn()
				)
			).rejects.toBeDefined();
		expect(session.restore).toHaveBeenCalledTimes(1);
	});
	it('refuses a foreign plan, repository snapshot or changed tags during metadata resolution', async () => {
		await expect(service.testMetadata(backup.id, 'plan-other', snapshotId)).rejects.toThrow();
		await expect(service.testMetadata(backup.id, plan.id, 'b'.repeat(64))).rejects.toThrow();
		session.snapshot.mockResolvedValue({ id: snapshotId, paths: [], tags: ['pluton-plan-other'] });
		await expect(service.testMetadata(backup.id, plan.id, snapshotId)).rejects.toThrow();
		expect(session.restore).not.toHaveBeenCalled();
	});
	it('counts regular files separately and preserves empty directories without including a partial parent subtree', async () => {
		const entries = [
			...nodes,
			{ ...nodes[1], path: '/srv/example-app/empty', type: 'dir', size: 0 },
		];
		session.files.mockResolvedValue(entries as any);
		await (service as any).withIndex(
			await (service as any).context('backup-01'),
			async (index: any) => {
				const all = (service as any).select(index, config);
				expect([...all.files]).toHaveLength(6);
				expect(all.stats.files_restored).toBe(2);
				const selected = (service as any).select(index, {
					...config,
					includes: ['/srv/example-app/empty', '/srv/example-app/nested/data.txt'],
				});
				expect(selected.stats.files_restored).toBe(1);
				expect(selected.includes).toEqual(
					expect.arrayContaining(['/srv/example-app/empty', '/srv/example-app/nested'])
				);
				expect(selected.includes).not.toContain('/srv/example-app');
				const empty = (service as any).select(index, {
					...config,
					includes: ['/srv/example-app/empty'],
				});
				expect(empty.stats.files_restored).toBe(0);
				expect(empty.includes).toEqual(['/srv/example-app/empty']);
				expect(() =>
					(service as any).select(index, {
						...config,
						includes: ['/srv/example-app'],
						excludes: [
							'/srv/example-app/index.txt',
							'/srv/example-app/nested',
							'/srv/example-app/empty',
						],
					})
				).toThrow('No safely restorable entries');
			}
		);
	});

	describe('backups come first (docs/BACKUP_PRIORITY.md)', () => {
		let held: boolean;
		const priority = { held: jest.fn(async (..._backupIds: string[]) => held) };
		const until = async <T>(probe: () => T | undefined | Promise<T | undefined>) => {
			for (let i = 0; i < 400; i++) {
				const value = await probe();
				if (value !== undefined) return value;
				await new Promise(resolve => setTimeout(resolve, 5));
			}
			throw new Error('condition not reached');
		};
		/** Listings run until their session is aborted, like a long Restic listing. */
		const blockListing = () => {
			const original = withSession.getMockImplementation()!;
			withSession.mockImplementation(async (access, callback, signal?: AbortSignal) =>
				original(
					access,
					(value: ManagedRepositorySession) =>
						callback({
							...value,
							streamFiles: () =>
								new Promise((_resolve, reject) =>
									signal?.addEventListener(
										'abort',
										() => reject(new ManagedRepositoryAccessError('cancelled')),
										{ once: true }
									)
								),
						}),
					signal
				)
			);
			return () => withSession.mockImplementation(original);
		};
		const indexActivity = () => service.activity().filter(item => item.kind === 'snapshot-index');
		beforeEach(() => {
			held = false;
			priority.held.mockClear();
			service.setPriority(priority);
		});

		it('does not start a Browse index while a backup holds its storage server; Run now starts it', async () => {
			held = true;
			await expect(service.snapshotIndexStatus('backup-01')).resolves.toEqual({
				status: 'indexing',
				snapshotId,
				entries: 0,
				elapsedMs: 0,
				held: true,
			});
			await expect(service.browsePage('backup-01', {})).resolves.toEqual({
				status: 'indexing',
				retryAfterMs: 5000,
				indexedEntries: 0,
				elapsedMs: 0,
				held: true,
			});
			expect(priority.held).toHaveBeenCalledWith('backup-01');
			expect(session.streamFiles).not.toHaveBeenCalled();
			// Run now starts it, and a backup no longer pauses it.
			await expect(service.browsePage('backup-01', { runNow: true })).resolves.toMatchObject({
				status: 'indexing',
			});
			await service.enforce(priority);
			const ready = await until(async () => {
				const page = await service.browsePage('backup-01', {});
				return page.status === 'indexing' ? undefined : page;
			});
			expect(ready).toMatchObject({ snapshotId });
		});

		it('pauses a Browse index for a backup and builds it again once the backup ends', async () => {
			const restore = blockListing();
			await service.snapshotIndexStatus('backup-01');
			const [build] = await until(() => (indexActivity().length ? indexActivity() : undefined));
			expect(build).toMatchObject({ source: 'browse', backupId: 'backup-01', runNow: false, inUse: false });
			expect(build.id).toMatch(/^[a-f0-9]{32}$/);
			held = true;
			await service.enforce(priority);
			expect(indexActivity()).toEqual([]);
			// Polls while held report the wait and start nothing.
			await expect(service.snapshotIndexStatus('backup-01')).resolves.toMatchObject({ held: true });
			expect(indexActivity()).toEqual([]);
			restore();
			held = false;
			const state = await until(async () => {
				const value = await service.snapshotIndexStatus('backup-01');
				return value.status === 'ready' ? value : undefined;
			});
			expect(state).toEqual({ status: 'ready', snapshotId });
		});

		it('never pauses or stops an index a download waits on', async () => {
			const restore = blockListing();
			const download = new AbortController();
			const reading = service.withSnapshotIndex('backup-01', index => index.count, download.signal);
			const [build] = await until(() => (indexActivity().length ? indexActivity() : undefined));
			expect(build).toMatchObject({ source: 'recovery', inUse: true });
			held = true;
			await service.enforce(priority);
			expect(indexActivity()).toHaveLength(1);
			await expect(service.act(build.id, 'stop')).rejects.toMatchObject({
				statusCode: 409,
				message: 'A download or a restore is waiting for this index.',
			});
			await expect(service.act(build.id, 'run-now')).rejects.toMatchObject({ statusCode: 409 });
			download.abort();
			await expect(reading).rejects.toMatchObject({ code: 'cancelled' });
			restore();
		});

		it('stops a Browse index from the activity list, or keeps it running despite backups', async () => {
			const restore = blockListing();
			await service.snapshotIndexStatus('backup-01');
			const [build] = await until(() => (indexActivity().length ? indexActivity() : undefined));
			await expect(service.act(build.id, 'run-now')).resolves.toBe(true);
			held = true;
			await service.enforce(priority);
			expect(indexActivity()).toMatchObject([{ runNow: true }]);
			await expect(service.act(build.id, 'stop')).resolves.toBe(true);
			await expect(service.snapshotIndexStatus('backup-01')).rejects.toMatchObject({
				code: 'cancelled',
			});
			await expect(service.act(build.id, 'stop')).resolves.toBe(false);
			restore();
			held = false;
			await expect(service.snapshotIndexStatus('backup-01', true)).resolves.toMatchObject({
				status: 'indexing',
			});
		});
	});

	describe('Phase 6 reuse of exact staged restore', () => {
		const binding = () => ({
			planId: 'plan-01',
			backupId: 'backup-01',
			repositoryId: 'remote-repo-01',
			snapshotId,
		});
		async function workspace() {
			const target = path.join(scratch, 'phase6', 'files');
			await fs.mkdir(target, { recursive: true, mode: 0o700 });
			return target;
		}

	it('a known transport TLS failure cannot become primary availability or start a restore',async()=>{
		session.probe=jest.fn().mockRejectedValue(new ManagedRepositoryAccessError('tls-invalid'));
		await expect(service.primaryAvailability('backup-01','plan-01',new AbortController().signal)).rejects.toMatchObject({code:'tls-invalid'});
		expect(session.snapshot).not.toHaveBeenCalled();expect(session.restore).not.toHaveBeenCalled();
	});
	it('a metadata deadline after a connected transport stays uncertain rather than authorizing fallback',async()=>{
		session.probe=jest.fn().mockResolvedValue(undefined);session.snapshot.mockRejectedValue(new ManagedRepositoryAccessError('timeout'));
		await expect(service.primaryAvailability('backup-01','plan-01',new AbortController().signal)).rejects.toMatchObject({code:'repository-unavailable'});
		expect(session.probe).toHaveBeenCalledTimes(1);expect(session.restore).not.toHaveBeenCalled();
	});
	it('measures actual files/bytes against listing, verifies source tree, and uses no agent content calls', async () => {
			backup.sourceConfig = { includes: ['/srv/example-app'] };
			const target = await workspace();
			const check = jest.fn();
			const stages = jest.fn();
			await expect(
				service.testRestore(binding(), target, new AbortController().signal, stages, check)
			).resolves.toEqual({
				files: 2,
				bytes: 12,
				sourceTrees: 1,
				integrity: 'restic-restore-and-structure',
				databaseArtifactPaths: [],
			});
			expect(session.restore).toHaveBeenCalledWith(snapshotId, [], target);
			expect(stores.restores.create).not.toHaveBeenCalled();
			expect(Object.keys(stores.agents)).toEqual(['getAgentById']);
			expect(
				withSession.mock.calls.find(call => call[3]?.restoreTimeoutMs === 24 * 60 * 60_000)?.[3]
			).toEqual(
				expect.objectContaining({
					restoreTimeoutMs: 24 * 60 * 60_000,
					temporaryRoot: path.dirname(target),
				})
			);
		});
		posixIt(
			'Recovery Test verifies a snapshot whose extended attributes no archive carries',
			async () => {
				backup.sourceConfig = { includes: ['/srv/example-app'] };
				labelledSnapshotWithLink();
				await expect(
					service.testRestore(
						binding(),
						await workspace(),
						new AbortController().signal,
						jest.fn(),
						jest.fn()
					)
				).resolves.toMatchObject({ files: 2, bytes: 12, sourceTrees: 1 });
				expect(session.archive).toHaveBeenCalledTimes(2);
			}
		);
		it('canonical completion metadata binds a source alias to the exact archived tree; no historical alias guessing', async () => {
			backup.sourceConfig = { includes: ['/var/www/example-link'] };
			await expect(
				service.testRestore(
					binding(),
					await workspace(),
					new AbortController().signal,
					jest.fn(),
					jest.fn()
				)
			).rejects.toMatchObject({ code: 'source-tree-missing' });
			backup.completionStats.sourcePaths = ['/srv/example-app'];
			await expect(
				service.testRestore(
					binding(),
					await workspace(),
					new AbortController().signal,
					jest.fn(),
					jest.fn()
				)
			).resolves.toMatchObject({ sourceTrees: 1, files: 2 });
		});
		it('historical snapshot paths containing private absolute SQL locations are not mistaken for application directories', async () => {
			session.snapshot.mockResolvedValue({
				id: snapshotId,
				tags: ['pluton-plan-plan-01', 'pluton-backup-backup-01'],
				paths: [
					'/srv/example-app',
					'/var/lib/example-agent/jobs/job-example/pluton/database/app.sql',
				],
			});
			const result = await service.testRestore(
				binding(),
				await workspace(),
				new AbortController().signal,
				jest.fn(),
				jest.fn()
			);
			expect(result.sourceTrees).toBe(1);
		});
		it.each([{ repositoryId: 'other-repository' }, { snapshotId: 'b'.repeat(64) }])(
			'refuses changed binding before starting Restic',
			async patch => {
				await expect(
					service.testRestore(
						{ ...binding(), ...patch },
						await workspace(),
						new AbortController().signal,
						jest.fn(),
						jest.fn()
					)
				).rejects.toMatchObject({ code: 'snapshot-binding-mismatch' });
				expect(session.restore).not.toHaveBeenCalled();
			}
		);
		it('refuses wrong snapshot tags, unsupported special files and staging escapes before restore', async () => {
			session.files.mockResolvedValue([
				...nodes,
				{ ...nodes[2], path: '/srv/example-app/link', type: 'symlink' },
			] as any);
			await expect(
				service.testRestore(
					binding(),
					await workspace(),
					new AbortController().signal,
					jest.fn(),
					jest.fn()
				)
			).rejects.toMatchObject(
				process.platform === 'win32'
					? { code: 'unsupported-snapshot-file' }
					: { code: 'managed-export-refused', reason: 'unsafe-link-target' }
			);
			expect(session.restore).not.toHaveBeenCalled();
			session.files.mockResolvedValue([{ path: '/../escape', type: 'file', size: 2 }] as any);
			await expect(
				service.testRestore(
					binding(),
					path.join(scratch, 'phase6/files'),
					new AbortController().signal,
					jest.fn(),
					jest.fn()
				)
			).rejects.toBeDefined();
			expect(session.restore).not.toHaveBeenCalled();
		});
		it('refuses missing archived source tree and oversized/insufficient-disk workspaces', async () => {
			backup.sourceConfig = { includes: ['/srv/missing-source'] };
			const target = await workspace();
			await expect(
				service.testRestore(binding(), target, new AbortController().signal, jest.fn(), jest.fn())
			).rejects.toMatchObject({ code: 'source-tree-missing' });
			backup.sourceConfig = { includes: ['/srv/example-app'] };
			await expect(
				service.testRestore(
					binding(),
					target,
					new AbortController().signal,
					jest.fn(),
					jest.fn(),
					1
				)
			).rejects.toMatchObject({ code: 'workspace-size-limit' });
			const space = jest.spyOn(fs, 'statfs').mockResolvedValue({ bavail: 0, bsize: 4096 } as any);
			try {
				await expect(
					service.testRestore(binding(), target, new AbortController().signal, jest.fn(), jest.fn())
				).rejects.toMatchObject({ code: 'insufficient-space' });
			} finally {
				space.mockRestore();
			}
			expect(session.restore).not.toHaveBeenCalled();
		});
		it('fails when actual staged files are incomplete, despite a successful Restic summary', async () => {
			session.restore.mockResolvedValue({ files_restored: 999, bytes_restored: 999 });
			await expect(
				service.testRestore(
					binding(),
					await workspace(),
					new AbortController().signal,
					jest.fn(),
					jest.fn()
				)
			).rejects.toMatchObject({ code: 'restored-file-count-mismatch' });
		});
	});
	describe('remote full-snapshot Download', () => {
		function sink() {
			const chunks: Buffer[] = [];
			return {
				chunks,
				destination: new Writable({
					write(chunk, _, done) {
						chunks.push(chunk);
						done();
					},
				}),
			};
		}
		async function transfer(backupId = 'backup-01') {
			await prepareReady(backupId);
			const descriptor = await service.download(backupId, preparationIds.get(backupId));
			const { destination, chunks } = sink();
			const ready = jest.fn();
			try {
				await descriptor.streamTo(destination, new AbortController().signal, ready);
				return { descriptor, chunks, ready };
			} finally {
				destination.destroy();
			}
		}
		it('downloads a historical successful backup with its exact persisted ID, without staging or agent contact', async () => {
			await expect(prepareReady('backup-01')).resolves.toEqual({ streaming: true });
			const { descriptor, chunks, ready } = await transfer();
			expect(descriptor.fileName).toBe('backup-backup-01.tar');
			const bytes = Buffer.concat(chunks);
			expect(crypto.createHash('sha256').update(bytes).digest('hex')).toBe(
				descriptor.export!.archiveSha256
			);
			expect(bytes.length).toBe(descriptor.export!.archiveBytes);
			expect(bytes.subarray(-1024).every(byte => byte === 0)).toBe(true);
			expect(ready).toHaveBeenCalledTimes(1);
			expect(session.archive).toHaveBeenCalledWith(snapshotId, expect.any(Writable));
			expect(session.snapshot).toHaveBeenCalledWith(snapshotId);
			expect(session.files).toHaveBeenCalledWith(snapshotId);
			expect(withSession.mock.calls[1][0]).toEqual({
				options: await options(),
				password,
				repositoryPath: 'application',
			});
			expect(session.restore).not.toHaveBeenCalled();
			expect(stores.restores.create).not.toHaveBeenCalled();
			await expect(fs.stat(staging)).rejects.toMatchObject({ code: 'ENOENT' });
			// The only agent dependency is persisted identity metadata; no polling/enqueue/client.
			expect(Object.keys(stores.agents)).toEqual(['getAgentById']);
		});
		it.each([undefined, 'aaaaaaaa', 'latest', '../snapshot', 'b'.repeat(63), 'z'.repeat(64)])(
			'refuses invalid snapshot selector %s before repository access',
			async invalid => {
				backup.completionStats.snapshot_id = invalid;
				await expect(prepareReady('backup-01')).rejects.toMatchObject({
					statusCode: 409,
				});
				await expect(service.download('backup-01')).rejects.toMatchObject({ statusCode: 409 });
				expect(withSession).not.toHaveBeenCalled();
				expect(session.archive).not.toHaveBeenCalled();
			}
		);
		it.each(['failed', 'started', 'cancelled', 'pending', 'retrying'])(
			'refuses %s backup downloads',
			async status => {
				backup.status = status;
				await expect(prepareReady('backup-01')).rejects.toMatchObject({
					statusCode: 400,
				});
				await expect(service.download('backup-01')).rejects.toMatchObject({ statusCode: 400 });
				expect(withSession).not.toHaveBeenCalled();
			}
		);
		it.each([{ inProgress: true }, { success: false }])(
			'refuses inconsistent completed state %p',
			async state => {
				Object.assign(backup, state);
				await expect(service.download('backup-01')).rejects.toMatchObject({ statusCode: 400 });
			}
		);
		it('refuses an unknown backup and alternate storage/mirror selection', async () => {
			await expect(prepareReady('backup-01', 'mirror-01')).rejects.toMatchObject({
				statusCode: 400,
			});
			backup = null;
			await expect(prepareReady('missing')).rejects.toMatchObject({ statusCode: 404 });
			await expect(service.download('missing')).rejects.toMatchObject({ statusCode: 404 });
			expect(withSession).not.toHaveBeenCalled();
		});
		it.each(['agentId', 'planId', 'storageId', 'storagePath'])(
			'refuses changed repository binding %s before access',
			async field => {
				repository[field] = 'other-binding';
				await expect(prepareReady('backup-01')).rejects.toMatchObject({
					statusCode: 409,
				});
				await expect(service.download('backup-01')).rejects.toMatchObject({ statusCode: 409 });
				expect(withSession).not.toHaveBeenCalled();
			}
		);
		it.each([
			{ id: 'b'.repeat(64), tags: ['pluton-plan-plan-01', 'pluton-backup-backup-01'] },
			{ id: snapshotId, tags: ['pluton-plan-plan-02', 'pluton-backup-backup-01'] },
			{ id: snapshotId, tags: ['pluton-plan-plan-01', 'pluton-backup-backup-02'] },
		])('revalidates exact snapshot/plan/backup ownership on POST and GET', async snapshot => {
			session.snapshot.mockResolvedValue({ ...snapshot, paths: ['/srv/example-app'] });
			await expect(prepareReady('backup-01')).rejects.toMatchObject({ statusCode: 409 });
			await expect(transfer()).rejects.toMatchObject({ statusCode: 409 });
			expect(session.files).not.toHaveBeenCalled();
			expect(session.archive).not.toHaveBeenCalled();
		});
		it.each(['symlink', 'dev', 'fifo', 'socket'])(
			'refuses unsafe %s archive entries before download authorization',
			async type => {
				session.files.mockResolvedValue([{ ...nodes[2], type } as any]);
				await expect(prepareReady('backup-01')).rejects.toMatchObject({
					statusCode: 409,
					code: 'managed-export-refused',
					reason: type === 'symlink' ? 'unsafe-link-target' : 'unsupported-node-type',
				});
				await expect(
					service.download('backup-01', preparationIds.get('backup-01'))
				).rejects.toMatchObject({ statusCode: 409 });
				expect(session.archive).toHaveBeenCalledTimes(type === 'symlink' ? 1 : 0);
			}
		);
		it.each([
			'/srv/../escape',
			'/srv/%2e%2e/../escape',
			'/srv/example\\escape',
			'/srv/C:escape/../escape',
			'relative/file',
		])('refuses traversal/unsafe path %s before archive', async unsafe => {
			session.files.mockResolvedValue([{ ...nodes[2], path: unsafe } as any]);
			const expected = { statusCode: 422, code: 'metadata-invalid', reason: 'unsafe-path' };
			await expect(prepareReady('backup-01')).rejects.toMatchObject(expected);
			await expect(transfer()).rejects.toMatchObject(expected);
			expect(session.archive).not.toHaveBeenCalled();
		});
		it.each(['/srv/100%complete.txt', '/srv/%2e%2e/escape', '/srv/C:escape'])(
			'exports literal POSIX path %s without URL decoding or host-path interpretation',
			async exact => {
				session.files.mockResolvedValue([{ ...nodes[2], path: exact }] as any);
				await expect(prepareReady('backup-01')).resolves.toEqual({ streaming: true });
				await transfer();
				expect(session.archive).toHaveBeenCalledWith(snapshotId, expect.any(Writable));
				if (!exact.includes(':')) {
					const preview = await service.preview('backup-01', { ...config, includes: [exact] });
					expect(preview.files[0].path).toBe(exact);
				}
				await expect(
					service.preview('backup-01', { ...config, includes: ['/srv/not-present'] })
				).rejects.toMatchObject({ statusCode: 404 });
			}
		);
		it('sanitizes the filename even for malformed stored identifiers', async () => {
			const unsafeId = 'backup-01"\r\nInjected: value/..';
			session.snapshot.mockResolvedValue({
				id: snapshotId,
				tags: ['pluton-plan-plan-01', `pluton-backup-${unsafeId}`],
				paths: ['/srv/example-app'],
			});
			const { descriptor } = await transfer(unsafeId);
			expect(descriptor.fileName).toMatch(/^backup-[A-Za-z0-9_-]{1,80}\.tar$/);
			expect(descriptor.fileName).not.toMatch(/[\r\n"/]/);
		});
		it.each(['execution-failed', 'wrong-password', 'repository-unavailable'] as const)(
			'sanitizes %s archive failures in errors and logs',
			async code => {
				await prepareReady('backup-01');
				session.archive.mockRejectedValue(new ManagedRepositoryAccessError(code));
				await expect(transfer()).rejects.toMatchObject({
					code,
					message: `Managed repository access failed (${code}).`,
				});
				const logged = JSON.stringify(
					(planLogger as jest.Mock).mock.results.map(result => result.value.warn.mock.calls)
				);
				expect(logged).toContain('archive-stream');
				expect(logged).toContain(code);
				expect(logged).not.toMatch(/synthetic-.*password|encryptedPassword|rclone\.conf/);
			}
		);
		it.each(['archive-failed', 'timeout'] as const)(
			'preserves %s diagnostics when closing HTTP also aborts the request',
			async code => {
				const controller = new AbortController();
				await prepareReady('backup-01');
				session.archive.mockImplementation(async () => {
					controller.abort();
					throw new ManagedRepositoryAccessError(code);
				});
				const { destination } = sink();
				await expect(
					(await service.download('backup-01', preparationIds.get('backup-01'))).streamTo(
						destination,
						controller.signal,
						jest.fn()
					)
				).rejects.toMatchObject({ code });
				const records = (planLogger as jest.Mock).mock.results.flatMap(result =>
					result.value.warn.mock.calls.map((call: any[]) => call[0])
				);
				expect(records).toContainEqual({
					event: 'remote_download_failed',
					stage: 'archive-stream',
					code,
				});
				destination.destroy();
			}
		);
		it('does not expose arbitrary exceptions or credential materialization failures', async () => {
			await prepareReady('backup-01');
			session.archive.mockRejectedValue(new Error(`${password} synthetic-sftp-password`));
			await expect(transfer()).rejects.toMatchObject({
				code: 'execution-failed',
				message: 'Managed repository access failed (execution-failed).',
			});
			options.mockRejectedValue(new Error('synthetic-sftp-password raw config'));
			await expect(prepareReady('backup-01')).rejects.toMatchObject({
				code: 'credentials-unavailable',
			});
			expect(
				JSON.stringify(
					(planLogger as jest.Mock).mock.results.map(result => result.value.warn.mock.calls)
				)
			).not.toMatch(/synthetic-.*password/);
		});
		it('passes the HTTP abort signal through and refuses a cancelled preparation before any session operation', async () => {
			const controller = new AbortController();
			controller.abort();
			await expect(prepareReady('backup-01', undefined, controller.signal)).rejects.toMatchObject({
				code: 'cancelled',
			});
			expect(withSession).not.toHaveBeenCalled();
			expect(session.archive).not.toHaveBeenCalled();
		});
	});

	it('reports a failed build until explicit retry, then polls the new attempt without throwing the cleared error', async () => {
		session.streamFiles.mockRejectedValueOnce(new ManagedRepositoryAccessError('timeout'));
		await expect(prepareReady('backup-01')).rejects.toMatchObject({ reason: 'timeout' });
		await expect(service.browsePage('backup-01', {})).rejects.toMatchObject({ reason: 'timeout' });
		expect(session.streamFiles).toHaveBeenCalledTimes(1);
		await expect(service.browsePage('backup-01', { retry: true })).resolves.toMatchObject({
			status: 'indexing',
		});
		await prepareReady('backup-01');
		await expect(
			service.browsePage('backup-01', { path: '/srv/example-app', directoriesOnly: true })
		).resolves.toMatchObject({
			status: 'ready',
			total: 1,
			files: [expect.objectContaining({ path: '/srv/example-app/nested', type: 'dir' })],
		});
		expect(session.streamFiles).toHaveBeenCalledTimes(2);
	});
	it('slows Browse polling as a snapshot index keeps building', async () => {
		expect([0, 29_999, 30_000, 299_999, 300_000, 2 * 60 * 60_000].map(indexingRetryAfterMs)).toEqual([
			1000, 1000, 3000, 3000, 5000, 5000,
		]);
		await expect(service.browsePage('backup-01', {})).resolves.toMatchObject({
			status: 'indexing',
			retryAfterMs: 1000,
		});
		await prepareReady('backup-01');
	});
	it('pages and downloads a 100,000-file snapshot without invoking the array listing helper', async () => {
		session.files.mockImplementation(async () => {
			throw new Error('Whole listing must not be buffered.');
		});
		session.streamFiles.mockImplementation(async (_id, append) => {
			await append(nodes[0]);
			await append(nodes[1]);
			for (let i = 0; i < 100000; i++)
				await append({
					...nodes[2],
					name: `file-${String(i).padStart(6, '0')}.txt`,
					path: `/srv/example-app/file-${String(i).padStart(6, '0')}.txt`,
				});
		});
		await expect(
			service.browsePage('backup-01', { path: '/srv/example-app', limit: 200 })
		).resolves.toMatchObject({ status: 'indexing' });
		await prepareReady('backup-01');
		const page = await service.browsePage('backup-01', {
			path: '/srv/example-app',
			limit: 200,
			offset: 200,
		});
		expect(page).toMatchObject({ status: 'ready', total: 100000, offset: 200 });
		expect('files' in page && page.files.length).toBe(200);
		await expect(service.browse('backup-01')).rejects.toMatchObject({
			code: 'pagination-required',
		});
		const preview = await service.preview('backup-01', config);
		expect(preview.stats.total_files).toBe(100000);
		expect(preview.files).toHaveLength(5000);
		expect(preview.truncated).toBe(true);
		expect(session.files).not.toHaveBeenCalled();
		expect(session.streamFiles).toHaveBeenCalledTimes(1);
	}, 30000);
	it('validates the complete manifest beyond any displayed browse or preview page', async () => {
		session.streamFiles.mockImplementation(async (_id, append) => {
			await append(nodes[0]);
			await append(nodes[1]);
			for (let i = 0; i < 6000; i++)
				await append({
					...nodes[2],
					name: `file-${i}.txt`,
					path: `/srv/example-app/file-${i}.txt`,
				});
			await append({
				...nodes[2],
				name: 'unsafe-link',
				path: '/srv/example-app/unsafe-link',
				type: 'symlink',
			});
		});
		if (process.platform === 'win32')
			await expect(service.preview('backup-01', config)).rejects.toMatchObject({
				reason: 'posix-restore-required',
			});
		else
			await expect(service.preview('backup-01', config)).resolves.toHaveProperty(
				'stats.total_files',
				6000
			);
		await expect(prepareReady('backup-01')).rejects.toMatchObject({
			code: 'managed-export-refused',
			reason: 'unsafe-link-target',
		});
		expect(session.archive).toHaveBeenCalledTimes(1);
		expect(session.restore).not.toHaveBeenCalled();
	});
	it('refuses a cached index after repository binding or exact snapshot ownership changes', async () => {
		await prepareReady('backup-01');
		repository.storagePath = 'changed-repository';
		await expect(service.browsePage('backup-01', {})).rejects.toMatchObject({ statusCode: 409 });
		repository.storagePath = 'application';
		session.snapshot.mockResolvedValue({ id: snapshotId, tags: ['foreign-plan'], paths: [] });
		const descriptor = await service.download('backup-01', preparationIds.get('backup-01'));
		const destination = new Writable({
			write(_chunk, _encoding, done) {
				done();
			},
		});
		await expect(
			descriptor.streamTo(destination, new AbortController().signal, jest.fn())
		).rejects.toMatchObject({ statusCode: 409 });
		destination.destroy();
		expect(session.streamFiles).toHaveBeenCalledTimes(1);
	});
	it('browses a historical completed backup by its persisted FULL ID, never latest or tag search', async () => {
		const files = await service.browse('backup-01');
		expect(session.snapshot).toHaveBeenCalledWith(snapshotId);
		expect(session.files).toHaveBeenCalledWith(snapshotId);
		expect(files).toHaveLength(5);
		expect(files.find(file => file.path === '/srv')).toMatchObject({ isDirectory: true });
		expect(files.find(file => file.path === '/srv/example-app/nested')).toMatchObject({
			type: 'dir',
		});
		expect(files.find(file => file.path.endsWith('data.txt'))).toMatchObject({
			name: 'data.txt',
			size: 5,
			modifiedAt: '2026-01-01T00:00:00Z',
			srcPath: '/srv/example-app/nested/data.txt',
		});
		expect(withSession.mock.calls[0][0]).toMatchObject({ password, repositoryPath: 'application' });
		expect(JSON.stringify(files)).not.toMatch(/synthetic-.*password|encryptedPassword|rclone.conf/);
	});

	it.each([undefined, 'aaaaaaaa', 'latest', '../snapshot', 'b'.repeat(63), 'z'.repeat(64)])(
		'refuses absent/short/malformed snapshot ID %s before repository access',
		async id => {
			backup.completionStats.snapshot_id = id;
			await expect(service.browse('backup-01')).rejects.toMatchObject({ statusCode: 409 });
			expect(withSession).not.toHaveBeenCalled();
		}
	);
	it('refuses a missing snapshot without trying a different snapshot', async () => {
		session.snapshot.mockRejectedValue(new ManagedRepositoryAccessError('repository-unavailable'));
		await expect(service.browse('backup-01')).rejects.toMatchObject({
			code: 'repository-unavailable',
		});
		expect(session.files).not.toHaveBeenCalled();
	});
	it.each([
		{ id: 'b'.repeat(64), tags: ['pluton-plan-plan-01', 'pluton-backup-backup-01'] },
		{ id: snapshotId, tags: ['pluton-plan-plan-02', 'pluton-backup-backup-01'] },
		{ id: snapshotId, tags: ['pluton-plan-plan-01', 'pluton-backup-backup-02'] },
	])('refuses a snapshot with a cross-backup/plan identity', async snapshot => {
		session.snapshot.mockResolvedValue({ ...snapshot, paths: ['/srv/example-app'] });
		await expect(service.browse('backup-01')).rejects.toMatchObject({ statusCode: 409 });
		expect(session.files).not.toHaveBeenCalled();
	});
	it.each(['agentId', 'planId', 'storageId', 'storagePath'])(
		'refuses mismatched repository binding %s',
		async field => {
			repository[field] = 'another-binding';
			await expect(service.browse('backup-01')).rejects.toMatchObject({ statusCode: 409 });
			expect(withSession).not.toHaveBeenCalled();
		}
	);
	it('refuses unknown repository and cross-plan restore requests', async () => {
		await expect(service.preview('backup-01', config, 'plan-02')).rejects.toMatchObject({
			statusCode: 400,
		});
		repository = null;
		await expect(service.browse('backup-01')).rejects.toMatchObject({ statusCode: 409 });
	});
	it('does not pass credential decryption exception values to the client', async () => {
		options.mockRejectedValue(new Error('synthetic-sftp-password raw config'));
		await expect(service.browse('backup-01')).rejects.toMatchObject({
			message: 'Managed repository access failed (credentials-unavailable).',
		});
		repository.encryptedPassword = 'corrupted-encryption';
		await expect(service.browse('backup-01')).rejects.toMatchObject({
			code: 'credentials-unavailable',
		});
	});
	it.each(['wrong-password', 'execution-failed'] as const)(
		'sanitizes repository/auth failure %s',
		async code => {
			session.files.mockRejectedValue(new ManagedRepositoryAccessError(code));
			await expect(service.browse('backup-01')).rejects.toMatchObject({
				message: `Managed repository access failed (${code}).`,
			});
		}
	);
	it('rejects snapshot traversal and duplicate logical paths', async () => {
		session.files.mockResolvedValue([{ ...nodes[0], path: '/srv/../outside' }] as any);
		await expect(service.browse('backup-01')).rejects.toMatchObject({
			statusCode: 422,
			code: 'metadata-invalid',
		});
		session.files.mockResolvedValue([nodes[0], nodes[0]] as any);
		await expect(service.browse('backup-01')).rejects.toMatchObject({
			statusCode: 422,
			code: 'metadata-invalid',
		});
	});

	it('previews selected paths without creating a job or writing staging', async () => {
		const result = await service.preview(
			'backup-01',
			{ ...config, includes: ['/srv/example-app'], excludes: ['/srv/example-app/index.txt'] },
			'plan-01'
		);
		expect(result.stats).toMatchObject({ files_restored: 1, bytes_restored: 5 });
		expect(result.files.some(file => file.path.endsWith('index.txt'))).toBe(false);
		expect(stores.restores.create).not.toHaveBeenCalled();
		expect(session.restore).not.toHaveBeenCalled();
		await expect(fs.stat(staging)).rejects.toMatchObject({ code: 'ENOENT' });
	});
	it('previews exact entry counts by type, since the staged wizard never loads the inventory', async () => {
		session.files.mockResolvedValue([
			...nodes,
			{ ...nodes[2], path: '/srv/example-app/link', name: 'link', type: 'symlink', size: 0 },
		] as any);
		if (process.platform !== 'win32')
			await expect(service.preview('backup-01', config, 'plan-01')).resolves.toMatchObject({
				stats: { files_restored: 2, bytes_restored: 12 },
				counts: { full: true, files: 2, directories: 3, links: 1, entries: 6, totalEntries: 6 },
			});
		// A granular selection counts the ancestors the restore materializes as directories.
		await expect(
			service.preview('backup-01', { ...config, includes: ['/srv/example-app/nested'] }, 'plan-01')
		).resolves.toMatchObject({
			stats: { files_restored: 1, bytes_restored: 5 },
			counts: { full: false, files: 1, directories: 3, links: 0, entries: 4, totalEntries: 6 },
		});
		expect(stores.restores.create).not.toHaveBeenCalled();
	});
	posixIt(
		'stages a snapshot whose extended attributes no archive carries, still verifying links and hashes',
		async () => {
			labelledSnapshotWithLink();
			const id = await service.restore('backup-01', config, 'plan-01');
			await finish(id);
			expect(rows.get(id)).toMatchObject({ status: 'completed', inProgress: false });
			expect(rows.get(id).taskStats).toMatchObject({ files_restored: 2, bytes_restored: 12 });
			expect(await fs.readlink(path.join(rows.get(id).config.target, 'srv/example-app/link'))).toBe(
				'index.txt'
			);
			// The durable Full proof refused the label; a private proof verified the restore.
			expect(session.archive).toHaveBeenCalledTimes(2);
			// Full Download is unchanged: it still refuses rather than reuse the private proof.
			await expect(prepareReady('backup-01')).rejects.toMatchObject({
				reason: 'extended-attribute-unsupported',
			});
		}
	);
	posixIt('the private proof still fails a staged restore whose link target differs', async () => {
		labelledSnapshotWithLink('nested/data.txt');
		const id = await service.restore('backup-01', config, 'plan-01');
		await finish(id);
		expect(rows.get(id)).toMatchObject({ status: 'failed', inProgress: false });
		await expect(fs.stat(path.join(staging, `restore-${id}`))).rejects.toMatchObject({
			code: 'ENOENT',
		});
	});
	describe('skipping symbolic links in a staged restore', () => {
		const linkPath = '/srv/example-app/link';
		const linkNode = (pathname: string) => ({
			...nodes[2],
			path: pathname,
			name: path.posix.basename(pathname),
			type: 'symlink',
			size: 0,
		});
		/** Restic writes the link, absolute target included, unless it is excluded;
		 * `ignoreExclude` simulates a restore that wrote it anyway. */
		function snapshotWithLink(linkTarget = '/var/www/html/storage', ignoreExclude = false) {
			session.files.mockResolvedValue([...nodes, linkNode(linkPath)] as any);
			const restoreFiles = session.restore.getMockImplementation()!;
			session.restore.mockImplementation(async (id, includes, target, excludes = []) => {
				const result = await restoreFiles(id, includes, target);
				const selected =
					!includes.length ||
					includes.some(include => linkPath === include || linkPath.startsWith(`${include}/`));
				if (selected && (ignoreExclude || !excludes.includes(linkPath)))
					await fs.symlink(linkTarget, path.join(target, linkPath.slice(1)));
				return result;
			});
		}
		posixIt('the preview names where links are and what skipping them leaves out', async () => {
			snapshotWithLink();
			await expect(service.preview('backup-01', config, 'plan-01')).resolves.toMatchObject({
				counts: { full: true, links: 1, skippedLinks: 0, linkPaths: [linkPath] },
			});
			const skipped = await service.preview('backup-01', { ...config, skipLinks: true }, 'plan-01');
			expect(skipped).toMatchObject({
				stats: { files_restored: 2, bytes_restored: 12 },
				counts: {
					full: true,
					files: 2,
					directories: 3,
					links: 0,
					entries: 5,
					totalEntries: 6,
					skippedLinks: 1,
					linkPaths: [linkPath],
				},
			});
			expect(skipped.files.map(file => file.path)).not.toContain(linkPath);
			await expect(
				service.preview(
					'backup-01',
					{ ...config, includes: ['/srv/example-app'], skipLinks: true },
					'plan-01'
				)
			).resolves.toMatchObject({
				counts: { full: false, files: 2, directories: 3, links: 0, entries: 5, skippedLinks: 1 },
			});
			expect(stores.restores.create).not.toHaveBeenCalled();
			expect(session.restore).not.toHaveBeenCalled();
		});
		posixIt('stages everything else, even when a skipped link has an unsafe target', async () => {
			snapshotWithLink();
			const id = await service.restore('backup-01', { ...config, skipLinks: true }, 'plan-01');
			await finish(id);
			const row = rows.get(id);
			expect(row).toMatchObject({
				status: 'completed',
				inProgress: false,
				config: { skipLinks: true, stagingOnly: true, overwrite: 'never' },
			});
			expect(session.restore).toHaveBeenCalledWith(snapshotId, [], row.config.target, [linkPath]);
			expect(row.taskStats).toMatchObject({ files_restored: 2, bytes_restored: 12 });
			await expect(fs.lstat(path.join(row.config.target, linkPath.slice(1)))).rejects.toMatchObject(
				{ code: 'ENOENT' }
			);
			// No link is written, so no link proof is read from the repository.
			expect(session.archive).not.toHaveBeenCalled();
		});
		posixIt('a restore that writes a skipped link anyway fails validation', async () => {
			snapshotWithLink('index.txt', true);
			const id = await service.restore('backup-01', { ...config, skipLinks: true }, 'plan-01');
			await finish(id);
			expect(rows.get(id)).toMatchObject({ status: 'failed', inProgress: false });
			await expect(fs.stat(path.join(staging, `restore-${id}`))).rejects.toMatchObject({
				code: 'ENOENT',
			});
		});
		posixIt('a granular selection includes the rest of a link directory individually', async () => {
			snapshotWithLink();
			const id = await service.restore(
				'backup-01',
				{ ...config, includes: ['/srv/example-app'], skipLinks: true },
				'plan-01'
			);
			await finish(id);
			const row = rows.get(id);
			expect(row).toMatchObject({ status: 'completed', config: { skipLinks: true } });
			// Restic refuses --include with --exclude, so no exclude is passed here.
			expect(session.restore.mock.calls[0]).toHaveLength(3);
			expect([...session.restore.mock.calls[0][1]].sort()).toEqual([
				'/srv/example-app/index.txt',
				'/srv/example-app/nested',
			]);
			expect(row.taskStats).toMatchObject({ files_restored: 2, bytes_restored: 12 });
			await expect(fs.lstat(path.join(row.config.target, linkPath.slice(1)))).rejects.toMatchObject(
				{ code: 'ENOENT' }
			);
		});
		posixIt(
			'refuses link skipping it cannot express exactly, before any staging work',
			async () => {
				await expect(
					service.preview('backup-01', { ...config, skipLinks: 'yes' } as any, 'plan-01')
				).rejects.toMatchObject({ statusCode: 400 });
				// Each skipped link is one exact Restic --exclude, never a pattern.
				session.files.mockResolvedValue([...nodes, linkNode('/srv/example-app/li*nk')] as any);
				await expect(
					service.preview('backup-01', { ...config, skipLinks: true }, 'plan-01')
				).rejects.toMatchObject({
					statusCode: 400,
					message: expect.stringMatching(/pattern characters/),
				});
				await expect(
					service.restore('backup-01', { ...config, skipLinks: true }, 'plan-01')
				).rejects.toMatchObject({ statusCode: 400 });
				expect(stores.restores.create).not.toHaveBeenCalled();
				expect(session.restore).not.toHaveBeenCalled();
			}
		);
		posixIt('refuses to skip more links than one bounded Restic command can name', async () => {
			session.files.mockResolvedValue([
				...nodes,
				...Array.from({ length: 1025 }, (_, n) => linkNode(`/srv/example-app/nested/l-${n}`)),
			] as any);
			await expect(
				service.preview('backup-01', { ...config, skipLinks: true }, 'plan-01')
			).rejects.toMatchObject({ statusCode: 400, message: expect.stringMatching(/At most 1,024/) });
			// Without skipping, the preview still counts every link and lists the first 100.
			const listed = await service.preview('backup-01', config, 'plan-01');
			expect(listed.counts).toMatchObject({ links: 1025, skippedLinks: 0 });
			expect(listed.counts.linkPaths).toHaveLength(100);
		});
	});
	it('restores the exact full snapshot only to internal staging and persists normal restore stats', async () => {
		const id = await service.restore('backup-01', config, 'plan-01');
		await finish(id);
		const row = rows.get(id);
		expect(row).toMatchObject({
			sourceId: 'main',
			status: 'completed',
			inProgress: false,
			config: { stagingOnly: true, overwrite: 'never', snapshotId },
		});
		expect(row.config.target).toBe(path.join(staging, `restore-${id}`, 'files'));
		expect(session.restore).toHaveBeenCalledWith(snapshotId, [], row.config.target);
		expect(row.taskStats).toMatchObject({ files_restored: 2, bytes_restored: 12 });
		expect(await service.stats(row)).toMatchObject({
			success: true,
			result: { restoreId: id, stats: { files_restored: 2 }, restoredPaths: expect.any(Array) },
		});
		expect(service.progress(row)).toMatchObject({
			success: true,
			status: 'completed',
			events: [expect.objectContaining({ phase: 'finished', completed: true })],
		});
		if (process.platform !== 'win32')
			expect((await fs.stat(path.dirname(row.config.target))).mode & 0o777).toBe(0o700);
		expect(JSON.stringify(row)).not.toContain(password);
	});
	it('supports granular selection and a custom RELATIVE staging subfolder', async () => {
		const id = await service.restore(
			'backup-01',
			{ ...config, target: 'recovery/check', includes: ['/srv/example-app/nested'] },
			'plan-01'
		);
		await finish(id);
		expect(session.restore).toHaveBeenCalledWith(
			snapshotId,
			['/srv/example-app/nested'],
			path.join(staging, `restore-${id}`, 'files', 'recovery', 'check')
		);
		expect(rows.get(id).taskStats).toMatchObject({ files_restored: 1, bytes_restored: 5 });
	});
	it.each(['missing', 'wrong-size'])(
		'does not mark an incomplete staged file as completed: %s',
		async failure => {
			session.restore.mockImplementation(async (_, __, target) => {
				if (failure === 'wrong-size') {
					const directory = path.join(target, 'srv', 'example-app');
					await fs.mkdir(directory, { recursive: true });
					await fs.writeFile(path.join(directory, 'index.txt'), Buffer.alloc(8));
				}
				return { files_restored: 7, bytes_restored: 12 };
			});
			const id = await service.restore('backup-01', config);
			await finish(id);
			expect(rows.get(id)).toMatchObject({ status: 'failed', inProgress: false });
			expect(rows.get(id).errorMsg).not.toMatch(/ENOENT|index\.txt|synthetic-.*password/);
			await expect(fs.stat(path.join(staging, `restore-${id}`))).rejects.toMatchObject({
				code: 'ENOENT',
			});
		}
	);
	it.each([
		'../escape',
		'/srv/example-app',
		'C:/outside',
		'a/../../escape',
		'a\\escape',
		'%2e%2e/escape',
		'a//b',
		'file:stream',
	])('refuses target traversal/host destination %s before accessing repository', async target => {
		await expect(service.restore('backup-01', { ...config, target })).rejects.toMatchObject({
			statusCode: 400,
		});
		expect(withSession).not.toHaveBeenCalled();
		expect(session.restore).not.toHaveBeenCalled();
	});
	it.each(['/srv/../outside', '//srv/example-app', '/srv/example-app/*', '/srv/%2e%2e/../outside'])(
		'refuses unsafe snapshot selections %s',
		async file => {
			await expect(
				service.preview('backup-01', { ...config, includes: [file] })
			).rejects.toMatchObject({ statusCode: 400 });
		}
	);
	it.each([
		{ overwrite: 'always' },
		{ delete: true },
		{ fromStorage: true },
		{ replicationId: 'mirror-01' },
		{ storageId: 'other-storage' },
	])('refuses destructive/alternate recovery option %p', async invalid => {
		await expect(
			service.restore('backup-01', { ...config, ...invalid } as RestoreConfig)
		).rejects.toMatchObject({ statusCode: 400 });
		expect(session.restore).not.toHaveBeenCalled();
	});
	it.each(['symlink', 'dev', 'chardev', 'fifo', 'socket'])(
		'refuses an unsafe selected %s before native restore writes',
		async type => {
			session.files.mockResolvedValue([{ ...nodes[2], type }] as any);
			const requested = service.restore('backup-01', {
				...config,
				includes: ['/srv/example-app/index.txt'],
			});
			if (type !== 'symlink' || process.platform === 'win32') {
				await expect(requested).rejects.toMatchObject({ statusCode: 400 });
			} else {
				// POSIX admits link selection, then verifies the stored target before
				// calling Restic. The synthetic fixture intentionally has an absolute target.
				const id = await requested;
				await finish(id);
				expect(rows.get(id)).toMatchObject({ status: 'failed', inProgress: false });
				await expect(fs.stat(path.join(staging, `restore-${id}`))).rejects.toMatchObject({
					code: 'ENOENT',
				});
				expect(session.archive).toHaveBeenCalledTimes(1);
			}
			expect(session.restore).not.toHaveBeenCalled();
		}
	);
	it('cleans partial staging and persists only a closed error category on failure', async () => {
		session.restore.mockImplementation(async (_, __, target) => {
			await fs.writeFile(path.join(target, 'partial.txt'), 'synthetic partial data');
			throw new Error(`${password} synthetic-sftp-password raw stderr`);
		});
		const id = await service.restore('backup-01', config);
		await finish(id);
		expect(rows.get(id)).toMatchObject({
			status: 'failed',
			inProgress: false,
			errorMsg: 'Internal staged restore failed (staged-restore-failed).',
		});
		await expect(fs.stat(path.join(staging, `restore-${id}`))).rejects.toMatchObject({
			code: 'ENOENT',
		});
		expect(JSON.stringify(rows.get(id))).not.toContain(password);
		expect(service.progress(rows.get(id))).toMatchObject({
			success: false,
			status: 'failed',
			events: [
				expect.objectContaining({
					action: 'TASK_FAILED',
					completed: true,
					resticData: expect.objectContaining({ message_type: 'status', percent_done: 0 }),
				}),
			],
		});
	});
	it('cancels an executing restore before cleaning credentials/workspace', async () => {
		let executing: () => void;
		const started = new Promise<void>(resolve => {
			executing = resolve;
		});
		withSession.mockImplementation(async (_access, callback, signal) => {
			if (signal) {
				session.restore.mockImplementation(async () => {
					executing();
					return new Promise((_, reject) =>
						signal.addEventListener('abort', () =>
							reject(new ManagedRepositoryAccessError('cancelled'))
						)
					);
				});
			}
			return callback(session);
		});
		const id = await service.restore('backup-01', config);
		await started;
		await service.cancel(rows.get(id));
		expect(rows.get(id)).toMatchObject({ status: 'cancelled', inProgress: false });
		await expect(fs.stat(path.join(staging, `restore-${id}`))).rejects.toMatchObject({
			code: 'ENOENT',
		});
	});
	it('refuses a symlinked staging root without writing its destination', async () => {
		const outside = path.join(scratch, 'outside');
		await fs.mkdir(outside);
		await fs.symlink(outside, staging, process.platform === 'win32' ? 'junction' : 'dir');
		await expect(service.restore('backup-01', config)).rejects.toMatchObject({ statusCode: 400 });
		expect(await fs.readdir(outside)).toEqual([]);
		expect(session.restore).not.toHaveBeenCalled();
	});
	it('prevents duplicate restore preparation and respects existing running records', async () => {
		stores.restores.isRestoreRunning.mockResolvedValue(true);
		await expect(service.restore('backup-01', config)).rejects.toMatchObject({ statusCode: 409 });
		expect(session.restore).not.toHaveBeenCalled();
	});
	it('rejects a concurrent request while repository preflight is still running', async () => {
		let release!: () => void;
		const gate = new Promise<void>(resolve => {
			release = resolve;
		});
		const snapshot = session.snapshot.getMockImplementation()!;
		session.snapshot.mockImplementationOnce(async id => {
			await gate;
			return snapshot(id);
		});
		const pending = service.restore('backup-01', config);
		try {
			await expect(service.restore('backup-01', config)).rejects.toMatchObject({ statusCode: 409 });
		} finally {
			release();
		}
		const id = await pending;
		await finish(id);
		expect(stores.restores.create).toHaveBeenCalledTimes(1);
		expect(rows.get(id).status).toBe('completed');
	});
	it('rejects an unsafe result artifact without following it outside staging', async () => {
		const id = await service.restore('backup-01', config);
		await finish(id);
		const artifact = path.join(staging, `restore-${id}`, 'stats.json');
		await fs.unlink(artifact);
		const outside = path.join(scratch, 'outside');
		await fs.mkdir(outside);
		await fs.writeFile(path.join(outside, 'proof.txt'), 'unchanged fixture');
		await fs.symlink(outside, artifact, process.platform === 'win32' ? 'junction' : 'dir');
		await expect(service.stats(rows.get(id))).rejects.toMatchObject({
			statusCode: 404,
			message: 'Staged restore results are unavailable.',
		});
		expect(await fs.readFile(path.join(outside, 'proof.txt'), 'utf8')).toBe('unchanged fixture');
	});

	it('reads an S3 primary with the S3 access of its storage and never asks for SFTP options', async () => {
		const s3Options = {
			type: 's3',
			provider: 'Other',
			endpoint: 'https://s3.example.internal',
			force_path_style: 'true',
			use_accept_encoding_gzip: 'false',
			no_check_bucket: 'true',
			access_key_id: 'SYNTHETICKEY01',
			secret_access_key: 'synthetic-secret-key-01',
			env_auth: 'false',
		};
		const access = jest.fn(async () => s3Options);
		for (const record of [backup, plan, repository])
			Object.assign(record, { storageId: 'storage-s3', storagePath: 'bucket-01/agents/app-01' });
		const s3Service = new RemoteRepositoryRecoveryService(
			stores.repositories,
			stores.backups,
			stores.plans,
			stores.restores,
			{ getSftpRecoveryOptions: options, getRepositoryAccessOptions: access },
			stores.agents,
			{ withSession },
			secret,
			path.join(scratch, 's3-primary', 'managed-remote-restores')
		);
		try {
			await expect(s3Service.browse('backup-01')).resolves.toHaveLength(5);
			expect(access).toHaveBeenCalledWith('storage-s3');
			expect(options).not.toHaveBeenCalled();
			expect(withSession.mock.calls[0][0]).toEqual({
				options: s3Options,
				password,
				repositoryPath: 'bucket-01/agents/app-01',
			});
		} finally {
			await s3Service.close();
		}
	});
});
