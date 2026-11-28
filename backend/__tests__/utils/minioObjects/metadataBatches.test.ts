import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import {
	ManagedSnapshotIndexCache,
	type ManagedSnapshotIndex,
} from '../../../src/utils/restic/ManagedSnapshotIndex';
import {
	planMetadataBatches,
	unitFiles,
	unitInclude,
	type MetadataBatch,
	type MetadataBatchLimits,
} from '../../../src/utils/minioObjects/metadataBatches';

const B = '/srv/example-app/minio/example-bucket';

/** Restic include matching: `**` spans zero or more folders, `*` stays within one name. */
function resticMatch(include: string, filePath: string) {
	const pattern = include.slice(1).split('/');
	const parts = filePath.slice(1).split('/');
	const name = (glob: string, value: string) =>
		new RegExp(`^${glob.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')}$`, 'u').test(
			value
		);
	const match = (i: number, j: number): boolean => {
		if (i === pattern.length) return j === parts.length;
		if (pattern[i] === '**') {
			for (let k = j; k <= parts.length; k++) if (match(i + 1, k)) return true;
			return false;
		}
		return j < parts.length && name(pattern[i], parts[j]) && match(i + 1, j + 1);
	};
	return match(0, 0);
}

describe('MinIO metadata batches', () => {
	let root: string;
	let cache: ManagedSnapshotIndexCache;
	let generation = 0;
	beforeEach(async () => {
		root = await fs.mkdtemp(path.join(os.tmpdir(), 'minio-batches-'));
		cache = new ManagedSnapshotIndexCache(path.join(root, 'indexes'));
	});
	afterEach(async () => {
		await cache.close();
		await fs.rm(root, { recursive: true, force: true });
	});

	/** A real snapshot index holding these bucket-relative files and their folders. */
	const withIndex = <T>(
		files: Record<string, number>,
		consume: (index: ManagedSnapshotIndex) => Promise<T>
	) => {
		const nodes = new Map<string, number | null>();
		for (const [file, size] of Object.entries(files)) {
			const full = `${B}/${file}`;
			nodes.set(full, size);
			for (
				let parent = path.posix.dirname(full);
				parent !== '/';
				parent = path.posix.dirname(parent)
			)
				if (!nodes.has(parent)) nodes.set(parent, null);
		}
		return cache.use(
			ManagedSnapshotIndexCache.key({ test: ++generation }),
			async append => {
				for (const [node, size] of [...nodes].sort(([a], [b]) => (a < b ? -1 : 1)))
					append({
						struct_type: 'node',
						path: node,
						name: path.posix.basename(node),
						type: size === null ? 'dir' : 'file',
						size: size ?? 0,
						mtime: '2026-01-01T00:00:00Z',
					});
			},
			consume
		);
	};
	const plan = (index: ManagedSnapshotIndex, limits: MetadataBatchLimits) =>
		planMetadataBatches(index, B, index.namedBelow(B, 'xl.meta'), limits, async () => undefined);

	/**
	 * Every xl.meta is selected by exactly one include; each unit lists exactly
	 * what its include selects, with its recorded size; batches respect the
	 * limits unless they hold a unit that cannot be split (`oversized`).
	 */
	const check = (
		index: ManagedSnapshotIndex,
		batches: MetadataBatch[],
		limits: MetadataBatchLimits,
		oversized: string[] = []
	) => {
		const all = index.filesNamedBelow(B, 'xl.meta', undefined, 100_000);
		const includes = batches.flatMap(batch => batch.includes);
		for (const include of includes)
			expect(include).toMatch(/^(?:\/[^/*?[\]\\]+)+(?:\*?\/\*\*)?\/xl\.meta$/u);
		for (const file of all)
			expect([
				file.path,
				includes.filter(include => resticMatch(include, file.path)).length,
			]).toEqual([file.path, 1]);
		for (const batch of batches) {
			expect(batch.includes).toEqual(batch.units.map(unitInclude));
			expect(batch.units.length).toBeLessThanOrEqual(limits.maxIncludes);
			if (!batch.includes.some(include => oversized.includes(include)))
				expect(batch.bytes).toBeLessThanOrEqual(limits.batchBytes);
			expect(batch.bytes).toBe(batch.units.reduce((sum, unit) => sum + unit.bytes, 0));
			for (const unit of batch.units) {
				// A small page size exercises paging and the end of a prefix range.
				const listed = [...unitFiles(index, unit, 3)].flat();
				const include = unitInclude(unit);
				expect(listed.map(file => file.path)).toEqual(
					all.filter(file => resticMatch(include, file.path)).map(file => file.path)
				);
				expect(listed.reduce((sum, file) => sum + file.size, 0)).toBe(unit.bytes);
				expect(listed).toHaveLength(unit.files);
			}
		}
		expect(batches.reduce((sum, batch) => sum + batch.files, 0)).toBe(all.length);
		return includes;
	};

	it('keeps the single include of a bucket whose metadata fits one batch', async () => {
		await withIndex({ 'hello.txt/xl.meta': 10, 'docs/a.txt/xl.meta': 20 }, async index => {
			const limits = { batchBytes: 30, maxIncludes: 4 };
			const batches = await plan(index, limits);
			expect(check(index, batches, limits)).toEqual([`${B}/**/xl.meta`]);
		});
	});

	it('splits nested folders and packs the parts by size and include count', async () => {
		const files = {
			'2026/01/a/xl.meta': 40,
			'2026/01/b/xl.meta': 40,
			'2026/02/c/xl.meta': 40,
			'import/x/xl.meta': 30,
			'persyaratan/p/xl.meta': 30,
			'persyaratan/q/xl.meta': 30,
			'root.txt/xl.meta': 5,
		};
		await withIndex(files, async index => {
			const limits = { batchBytes: 64, maxIncludes: 2 };
			const batches = await plan(index, limits);
			check(index, batches, limits);
			expect(batches.map(batch => batch.includes)).toEqual([
				[`${B}/2026/01/a*/**/xl.meta`],
				[`${B}/2026/01/b*/**/xl.meta`],
				[`${B}/2026/02*/**/xl.meta`],
				[`${B}/i*/**/xl.meta`],
				[`${B}/p*/**/xl.meta`],
				[`${B}/r*/**/xl.meta`],
			]);
		});
	});

	it('splits a folder of many objects by the leading characters of their names', async () => {
		const files: Record<string, number> = { 'uploads/xl.meta': 7 };
		for (let i = 0; i < 300; i++) files[`uploads/${(i * 7919).toString(16)}.pdf/xl.meta`] = 10;
		await withIndex(files, async index => {
			const limits = { batchBytes: 400, maxIncludes: 8 };
			const batches = await plan(index, limits);
			const includes = check(index, batches, limits);
			// The object stored at the folder itself is an exact include.
			expect(includes).toContain(`${B}/uploads/xl.meta`);
			for (const include of includes.filter(value => value !== `${B}/uploads/xl.meta`))
				expect(include).toMatch(
					/^\/srv\/example-app\/minio\/example-bucket\/uploads\/[0-9a-f]+\*\/\*\*\/xl\.meta$/
				);
			// A few batches of few includes, not one include per object.
			expect(batches.length).toBeLessThanOrEqual(12);
			expect(includes.length).toBeLessThan(100);
		});
	});

	it('keeps names that are prefixes of other names apart', async () => {
		const files = {
			'a/1/xl.meta': 30,
			'a-b/1/xl.meta': 30,
			'a.b/xl.meta': 30,
			'ab/xl.meta': 30,
			'abc/1/xl.meta': 30,
			'abc/2/xl.meta': 30,
			'abd/xl.meta': 30,
			// Keys may start with a dot: the prefix `.` is a valid include.
			'.env/xl.meta': 15,
			'.git/x/xl.meta': 15,
		};
		await withIndex(files, async index => {
			const limits = { batchBytes: 40, maxIncludes: 3 };
			expect(check(index, await plan(index, limits), limits)).toContain(`${B}/.*/**/xl.meta`);
		});
	});

	it('groups names outside ASCII by whole characters', async () => {
		const files = {
			'é1/xl.meta': 30,
			'é2/xl.meta': 30,
			'😀x/xl.meta': 30,
			'😀y/xl.meta': 30,
			'z/xl.meta': 30,
		};
		await withIndex(files, async index => {
			const limits = { batchBytes: 40, maxIncludes: 3 };
			const includes = check(index, await plan(index, limits), limits);
			expect(includes).toEqual(
				expect.arrayContaining([
					`${B}/é1*/**/xl.meta`,
					`${B}/é2*/**/xl.meta`,
					`${B}/😀x*/**/xl.meta`,
					`${B}/😀y*/**/xl.meta`,
				])
			);
		});
	});

	it('keeps names an include cannot hold in one larger unit', async () => {
		// A folder whose child names start with a glob character is restored whole.
		await withIndex(
			{
				'uploads/[draft]/xl.meta': 30,
				'uploads/a/xl.meta': 30,
				'uploads/b/xl.meta': 30,
				'x/xl.meta': 30,
			},
			async index => {
				const limits = { batchBytes: 40, maxIncludes: 3 };
				const includes = check(index, await plan(index, limits), limits, [
					`${B}/uploads/**/xl.meta`,
				]);
				expect(includes).toEqual([`${B}/uploads/**/xl.meta`, `${B}/x*/**/xl.meta`]);
			}
		);
		// Deeper, only the prefix group that would need the character stays whole.
		await withIndex(
			{ 'docs/a*b/xl.meta': 30, 'docs/a?c/xl.meta': 30, 'docs/b/xl.meta': 30 },
			async index => {
				const limits = { batchBytes: 40, maxIncludes: 3 };
				const includes = check(index, await plan(index, limits), limits, [
					`${B}/docs/a*/**/xl.meta`,
				]);
				expect(includes).toEqual([`${B}/docs/a*/**/xl.meta`, `${B}/docs/b*/**/xl.meta`]);
			}
		);
	});

	it('stops planning when the listing is cancelled', async () => {
		await withIndex({ 'a/xl.meta': 30, 'b/xl.meta': 30 }, async index => {
			const cancelled = Object.assign(new Error('cancelled'), { code: 'cancelled' });
			await expect(
				planMetadataBatches(
					index,
					B,
					index.namedBelow(B, 'xl.meta'),
					{ batchBytes: 40, maxIncludes: 3 },
					async () => {
						throw cancelled;
					}
				)
			).rejects.toBe(cancelled);
		});
	});
});
