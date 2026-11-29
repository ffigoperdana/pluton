import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { ManagedSnapshotIndexCache } from '../../../src/utils/restic/ManagedSnapshotIndex';

// docs/BACKUP_PRIORITY.md: Browse builds are deferred while a backup uses their storage server.
const key = (id: string) =>
	ManagedSnapshotIndexCache.key({ repository: 'repository-01', backup: id });
const node = (value: string, type = 'dir') => ({
	struct_type: 'node' as const,
	path: value,
	name: path.posix.basename(value),
	type: type as 'dir' | 'file',
	size: type === 'file' ? 7 : 0,
	mtime: '2026-01-01T00:00:00Z',
});
const populate = async (append: (value: ReturnType<typeof node>) => void) => {
	append(node('/srv'));
	append(node('/srv/file.txt', 'file'));
};
/** A build that runs until it is aborted, like a long Restic listing. */
const endless =
	(started?: () => void, append?: (value: ReturnType<typeof node>) => void) =>
	async (add: (value: ReturnType<typeof node>) => void, signal: AbortSignal) => {
		add(node('/srv'));
		append?.(node('/srv'));
		started?.();
		await new Promise<void>((_resolve, reject) => {
			const stop = () => reject(Object.assign(new Error('listing stopped'), { code: 'cancelled' }));
			if (signal.aborted) stop();
			signal.addEventListener('abort', stop, { once: true });
		});
	};
const running = () => {
	let started!: () => void;
	const promise = new Promise<void>(resolve => (started = resolve));
	return { started, promise };
};
const settle = () => new Promise(resolve => setTimeout(resolve, 5));

describe('Browse index builds and backups', () => {
	let root: string, cache: ManagedSnapshotIndexCache;
	beforeEach(async () => {
		root = await fs.mkdtemp(path.join(os.tmpdir(), 'index-priority-'));
		cache = new ManagedSnapshotIndexCache(path.join(root, 'indexes'));
	});
	afterEach(async () => {
		await cache.close();
		await fs.rm(root, { recursive: true, force: true });
	});

	it('lists the builds in progress without paths, and nothing once they settle', async () => {
		const build = running();
		await cache.start(key('A'), endless(build.started), true);
		await build.promise;
		expect(cache.building()).toEqual([
			{ key: key('A'), entries: 1, elapsedMs: expect.any(Number), prepared: false, readers: 0 },
		]);
		expect(JSON.stringify(cache.building())).not.toContain('/srv');
		await cache.defer(key('A'));
		expect(cache.building()).toEqual([]);
	});

	it('defers a Browse build nothing waits on: it is missing, not failed, and builds again later', async () => {
		const build = running();
		await cache.start(key('A'), endless(build.started), true);
		await build.promise;
		await expect(cache.defer(key('A'))).resolves.toBe(true);
		expect(cache.status(key('A'))).toBe('missing');
		expect(cache.failure(key('A'))).toBeUndefined();
		expect(cache.inspect(key('A'))).toBeUndefined();
		// Nothing of the stopped build stays on disk.
		expect(
			(await fs.readdir(path.join(root, 'indexes'))).filter(name => name.startsWith('index-'))
		).toEqual([]);
		// The next Browse request starts it again.
		await cache.start(key('A'), populate, true);
		for (let i = 0; i < 200 && cache.status(key('A')) !== 'ready'; i++) await settle();
		expect(cache.status(key('A'))).toBe('ready');
		await expect(cache.defer(key('A'))).resolves.toBe(false);
		await expect(cache.defer(key('missing'))).resolves.toBe(false);
	});

	it('never defers a build a download or restore waits on, or a prepared build', async () => {
		const build = running();
		await cache.start(key('A'), endless(build.started), true);
		await build.promise;
		// A restore leases the same index and waits for it.
		const reader = new AbortController();
		const restore = cache.use(key('A'), populate, index => index.count, reader.signal);
		await settle();
		expect(cache.building()).toMatchObject([{ readers: 1 }]);
		await expect(cache.defer(key('A'))).resolves.toBe(false);
		await expect(cache.stop(key('A'))).resolves.toBe(false);
		expect(cache.status(key('A'))).toBe('indexing');
		reader.abort();
		await expect(restore).rejects.toMatchObject({ code: 'cancelled' });
		await cache.close();
		cache = new ManagedSnapshotIndexCache(path.join(root, 'indexes'));

		const prepared = running();
		const { result } = await cache.prepare(key('P'), endless(prepared.started));
		await prepared.promise;
		expect(cache.building()).toMatchObject([{ prepared: true }]);
		await expect(cache.defer(key('P'))).resolves.toBe(false);
		await expect(cache.stop(key('P'))).resolves.toBe(false);
		await expect(cache.preempt(key('P'))).resolves.toBe(true);
		await expect(result).resolves.toBe('cancelled');
	});

	it('stops a Browse build on request: it fails as cancelled until it is retried', async () => {
		const build = running();
		await cache.start(key('A'), endless(build.started), true);
		await build.promise;
		await expect(cache.stop(key('A'))).resolves.toBe(true);
		expect(cache.status(key('A'))).toBe('failed');
		expect(cache.failure(key('A'))).toMatchObject({
			code: 'cancelled',
			message: 'Snapshot operation was cancelled.',
		});
		// Browse polling does not start it again; an explicit retry does.
		await expect(cache.start(key('A'), populate, true)).rejects.toMatchObject({
			code: 'cancelled',
		});
		await cache.retry(key('A'));
		expect(cache.status(key('A'))).toBe('missing');
		await expect(cache.stop(key('A'))).resolves.toBe(false);
		await expect(cache.stop(key('missing'))).resolves.toBe(false);
	});
});
