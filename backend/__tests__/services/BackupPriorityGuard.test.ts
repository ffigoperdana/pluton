const mockWarn = jest.fn();
jest.mock('../../src/utils/logger', () => ({
	...jest.requireActual('../../src/utils/logger'),
	planLogger: jest.fn(() => ({ warn: mockWarn, info: jest.fn(), error: jest.fn() })),
}));

import {
	BACKUP_PRIORITY_LIMITS,
	BackupPriorityError,
	BackupPriorityGuard,
	storageServer,
	type BackupPriorityParticipant,
	type BackupPrioritySource,
} from '../../src/services/BackupPriorityGuard';
import { AppError } from '../../src/utils/AppError';

type StorageRecord = { type?: string | null; settings?: unknown } | null | undefined;

const sftp = (host: unknown, port?: unknown): StorageRecord => ({
	type: 'sftp',
	settings: port === undefined ? { host } : { host, port },
});

/** A controllable promise for overlap tests. */
const deferred = () => {
	let resolve!: () => void;
	const promise = new Promise<void>(done => (resolve = done));
	return { promise, resolve };
};

describe('storageServer', () => {
	it('gives two SFTP storages on one host and port the same identity', () => {
		const first = storageServer('storage-a', sftp('sftp.example.internal', 2222));
		const second = storageServer('storage-b', sftp('sftp.example.internal', 2222));
		expect(first).toBe('sftp://sftp.example.internal:2222');
		expect(second).toBe(first);
	});

	it('normalises host case and surrounding whitespace', () => {
		expect(storageServer('storage-a', sftp('  SFTP.Example.Internal \t', 22))).toBe(
			storageServer('storage-b', sftp('sftp.example.internal', 22))
		);
	});

	it.each([
		['missing', undefined],
		['zero', 0],
		['negative', -1],
		['fractional', 22.5],
		['non-numeric', 'ssh'],
	])('uses port 22 when the port is %s', (_name, port) => {
		expect(storageServer('storage-a', sftp('192.0.2.10', port))).toBe('sftp://192.0.2.10:22');
	});

	it('accepts a numeric port given as text', () => {
		expect(storageServer('storage-a', sftp('192.0.2.10', '2222'))).toBe('sftp://192.0.2.10:2222');
	});

	it('distinguishes ports on the same host', () => {
		expect(storageServer('storage-a', sftp('192.0.2.10', 22))).not.toBe(
			storageServer('storage-b', sftp('192.0.2.10', 2222))
		);
	});

	it.each([
		['an S3 storage', { type: 's3', settings: { host: 'sftp.example.internal', port: 22 } }],
		['an SFTP storage without a host', { type: 'sftp', settings: {} }],
		['an SFTP storage with a blank host', sftp('   ')],
		['an SFTP storage with a non-text host', sftp(1234)],
		['an SFTP storage without settings', { type: 'sftp' }],
		['an SFTP storage with null settings', { type: 'sftp', settings: null }],
		['a storage without a type', { settings: { host: 'sftp.example.internal' } }],
		['a missing storage record', null],
		['an undefined storage record', undefined],
	])('treats %s as its own server', (_name, storage) => {
		expect(storageServer('storage-a', storage as StorageRecord)).toBe('storage:storage-a');
	});
});

describe('BackupPriorityError', () => {
	it('is a 409 application error with a stable code', () => {
		const error = new BackupPriorityError();
		expect(error).toBeInstanceOf(AppError);
		expect(error).toBeInstanceOf(BackupPriorityError);
		expect(error.statusCode).toBe(409);
		expect(error.code).toBe('backup-priority');
		expect(error.message).toMatch(/Run now/);
		expect(new BackupPriorityError('Custom wait').message).toBe('Custom wait');
	});
});

describe('BackupPriorityGuard', () => {
	let clock: number;
	let busy: string[];
	let backupStorages: Record<string, string | undefined>;
	let storages: Record<string, StorageRecord>;
	let source: {
		busyStorages: jest.Mock<Promise<string[]>, [Date]>;
		storageOf: jest.Mock<Promise<string | undefined>, [string]>;
		storage: jest.Mock<Promise<StorageRecord>, [string]>;
	};
	let guard: BackupPriorityGuard;
	const now = () => clock;

	beforeEach(() => {
		mockWarn.mockReset();
		clock = Date.parse('2026-11-01T10:00:00Z');
		busy = [];
		backupStorages = { 'backup-01': 'storage-a', 'backup-02': 'storage-c' };
		storages = {
			'storage-a': sftp('sftp.example.internal', 22),
			'storage-b': sftp('SFTP.example.internal '),
			'storage-c': sftp('192.0.2.10', 22),
			'storage-s3': { type: 's3', settings: {} },
		};
		source = {
			busyStorages: jest.fn(async (_since: Date) => busy),
			storageOf: jest.fn(async (backupId: string) => backupStorages[backupId]),
			storage: jest.fn(async (storageId: string) => storages[storageId]),
		};
		guard = new BackupPriorityGuard(source, BACKUP_PRIORITY_LIMITS, now);
	});

	afterEach(() => guard.close());

	describe('held', () => {
		it('holds a backup whose storage shares the SFTP server of an active backup', async () => {
			busy = ['storage-b'];
			await expect(guard.held('backup-01')).resolves.toBe(true);
			expect(source.storageOf).toHaveBeenCalledWith('backup-01');
		});

		it('does not hold a backup on another server', async () => {
			busy = ['storage-b'];
			await expect(guard.held('backup-02')).resolves.toBe(false);
		});

		it('holds when any of several backups shares a busy server', async () => {
			busy = ['storage-c'];
			await expect(guard.held('backup-01', 'backup-02')).resolves.toBe(true);
			await expect(guard.held('backup-01')).resolves.toBe(false);
		});

		it('does not hold anything while no storage is busy, without reading backups', async () => {
			busy = [];
			await expect(guard.held('backup-01')).resolves.toBe(false);
			expect(source.storageOf).not.toHaveBeenCalled();
			expect(source.storage).not.toHaveBeenCalled();
		});

		it('does not hold an unknown backup', async () => {
			busy = ['storage-a'];
			await expect(guard.held('backup-unknown')).resolves.toBe(false);
		});

		it('does not hold when no backup is given', async () => {
			busy = ['storage-a'];
			await expect(guard.held()).resolves.toBe(false);
		});

		it('reads busy storages from the active backup window', async () => {
			busy = ['storage-a'];
			await guard.held('backup-01');
			expect(source.busyStorages).toHaveBeenCalledTimes(1);
			expect(source.busyStorages.mock.calls[0][0].getTime()).toBe(
				clock - BACKUP_PRIORITY_LIMITS.activeWindowMs
			);
		});

		it('reads each busy storage record once when storages repeat', async () => {
			busy = ['storage-c', 'storage-c', 'storage-c'];
			await guard.held('backup-02');
			expect(source.storage.mock.calls.filter(([id]) => id === 'storage-c')).toHaveLength(1);
		});

		it('counts replication storages like backup storages', async () => {
			// The application merges active backup storages with running replication transfers.
			const backups = { activeStorageIds: jest.fn(async (_since: Date) => [] as string[]) };
			const replication = { runningStorageIds: jest.fn(() => ['storage-x', 'storage-s3']) };
			const merged: BackupPrioritySource = {
				busyStorages: async since => [
					...(await backups.activeStorageIds(since)),
					...replication.runningStorageIds(),
				],
				storageOf: source.storageOf,
				storage: source.storage,
			};
			backupStorages['backup-03'] = 'storage-s3';
			guard = new BackupPriorityGuard(merged, BACKUP_PRIORITY_LIMITS, now);
			// A non-SFTP replication destination holds only reads of that same storage.
			await expect(guard.held('backup-03')).resolves.toBe(true);
			await expect(guard.held('backup-01')).resolves.toBe(false);
			expect(replication.runningStorageIds).toHaveBeenCalled();
		});

		it('holds a read on an SFTP replication destination of the same server', async () => {
			guard = new BackupPriorityGuard(
				{ ...source, busyStorages: async () => ['storage-replica'] },
				BACKUP_PRIORITY_LIMITS,
				now
			);
			storages['storage-replica'] = sftp('sftp.example.internal', 22);
			await expect(guard.held('backup-01')).resolves.toBe(true);
		});

		it.each([
			['busy storages', 'busyStorages'],
			['the backup storage', 'storageOf'],
			['a storage record', 'storage'],
		] as const)('fails closed when reading %s rejects', async (_name, method) => {
			busy = ['storage-a'];
			source[method].mockRejectedValue(new Error('database unavailable'));
			await expect(guard.held('backup-01')).resolves.toBe(true);
		});

		it('fails closed when a source throws synchronously', async () => {
			source.busyStorages.mockImplementation(() => {
				throw new Error('database unavailable');
			});
			await expect(guard.held('backup-01')).resolves.toBe(true);
		});

		it('does not cache a failed busy-storage read', async () => {
			source.busyStorages.mockRejectedValueOnce(new Error('database unavailable'));
			await expect(guard.held('backup-01')).resolves.toBe(true);
			// Same instant: the failure is not served from the cache.
			await expect(guard.held('backup-01')).resolves.toBe(false);
			expect(source.busyStorages).toHaveBeenCalledTimes(2);
		});
	});

	describe('caching', () => {
		it('reuses busy storages within cacheMs and reads them again after', async () => {
			busy = ['storage-a'];
			await expect(guard.held('backup-01')).resolves.toBe(true);
			busy = [];
			clock += BACKUP_PRIORITY_LIMITS.cacheMs - 1;
			await expect(guard.held('backup-01')).resolves.toBe(true);
			expect(source.busyStorages).toHaveBeenCalledTimes(1);
			clock += 1;
			await expect(guard.held('backup-01')).resolves.toBe(false);
			expect(source.busyStorages).toHaveBeenCalledTimes(2);
		});

		it('shares one busy-storage read between concurrent checks', async () => {
			busy = ['storage-a'];
			await expect(
				Promise.all([guard.held('backup-01'), guard.held('backup-02'), guard.held('backup-01')])
			).resolves.toEqual([true, false, true]);
			expect(source.busyStorages).toHaveBeenCalledTimes(1);
		});

		it('remembers the storage of a backup', async () => {
			busy = ['storage-a'];
			await guard.held('backup-01');
			clock += BACKUP_PRIORITY_LIMITS.cacheMs;
			await guard.held('backup-01');
			expect(source.storageOf).toHaveBeenCalledTimes(1);
		});

		it('does not remember an unknown backup', async () => {
			busy = ['storage-a'];
			await expect(guard.held('backup-03')).resolves.toBe(false);
			backupStorages['backup-03'] = 'storage-b';
			await expect(guard.held('backup-03')).resolves.toBe(true);
			expect(source.storageOf).toHaveBeenCalledTimes(2);
		});

		it('keeps a server identity for serverMs and reads it again after', async () => {
			busy = ['storage-a'];
			await expect(guard.held('backup-01')).resolves.toBe(true);
			await expect(guard.held('backup-02')).resolves.toBe(false);
			const reads = () => source.storage.mock.calls.filter(([id]) => id === 'storage-a').length;
			expect(reads()).toBe(1);
			// storage-a moves to the server of storage-c; the remembered identity still applies.
			storages['storage-a'] = sftp('192.0.2.10', 22);
			clock += BACKUP_PRIORITY_LIMITS.serverMs - 1;
			await expect(guard.held('backup-02')).resolves.toBe(false);
			expect(reads()).toBe(1);
			// Past serverMs (and cacheMs), both the busy set and the identity are read again.
			clock += BACKUP_PRIORITY_LIMITS.cacheMs;
			await expect(guard.held('backup-02')).resolves.toBe(true);
			expect(reads()).toBe(2);
		});

		it('forgets remembered entries once the bound is reached', async () => {
			guard = new BackupPriorityGuard(
				source,
				{ ...BACKUP_PRIORITY_LIMITS, remembered: 1 } as unknown as typeof BACKUP_PRIORITY_LIMITS,
				now
			);
			busy = ['storage-a'];
			await guard.held('backup-01');
			await guard.held('backup-02');
			await guard.held('backup-01');
			expect(source.storageOf.mock.calls.map(([id]) => id)).toEqual([
				'backup-01',
				'backup-02',
				'backup-01',
			]);
		});
	});

	describe('tick', () => {
		const participant = (
			enforce: BackupPriorityParticipant['enforce'] = async () => undefined
		) => ({ enforce: jest.fn(enforce) });

		it('runs every participant with the guard as its priority', async () => {
			const first = participant();
			const second = participant();
			guard.add(first);
			guard.add(second);
			await guard.tick();
			expect(first.enforce).toHaveBeenCalledWith(guard);
			expect(second.enforce).toHaveBeenCalledWith(guard);
			expect(first.enforce.mock.invocationCallOrder[0]).toBeLessThan(
				second.enforce.mock.invocationCallOrder[0]
			);
		});

		it('does nothing without participants', async () => {
			await expect(guard.tick()).resolves.toBeUndefined();
		});

		it('keeps going when a participant fails and logs no error detail', async () => {
			const failing = participant(async () => {
				throw new TypeError('/srv/private/path sftp.example.internal');
			});
			const next = participant();
			guard.add(failing);
			guard.add(next);
			await expect(guard.tick()).resolves.toBeUndefined();
			expect(next.enforce).toHaveBeenCalledTimes(1);
			expect(mockWarn).toHaveBeenCalledTimes(1);
			expect(mockWarn.mock.calls[0][0]).toEqual({ reason: 'TypeError' });
			expect(JSON.stringify(mockWarn.mock.calls)).not.toContain('/srv/private/path');
			expect(JSON.stringify(mockWarn.mock.calls)).not.toContain('sftp.example.internal');
			// A failed pass does not block the next one.
			await guard.tick();
			expect(failing.enforce).toHaveBeenCalledTimes(2);
			expect(next.enforce).toHaveBeenCalledTimes(2);
		});

		it('logs an unknown reason for a non-error rejection', async () => {
			guard.add(participant(() => Promise.reject('plain text')));
			await guard.tick();
			expect(mockWarn.mock.calls[0][0]).toEqual({ reason: 'unknown' });
		});

		it('never overlaps itself', async () => {
			const gate = deferred();
			const slow = participant(() => gate.promise);
			guard.add(slow);
			const first = guard.tick();
			await guard.tick();
			await guard.tick();
			expect(slow.enforce).toHaveBeenCalledTimes(1);
			gate.resolve();
			await first;
			await guard.tick();
			expect(slow.enforce).toHaveBeenCalledTimes(2);
		});
	});

	describe('start and close', () => {
		beforeEach(() => jest.useFakeTimers());
		afterEach(() => jest.useRealTimers());

		it('ticks on an interval once started, only once per start, and stops when closed', async () => {
			const enforce = jest.fn(async () => undefined);
			guard = new BackupPriorityGuard(source, BACKUP_PRIORITY_LIMITS, now);
			guard.add({ enforce });
			await jest.advanceTimersByTimeAsync(BACKUP_PRIORITY_LIMITS.tickMs);
			expect(enforce).not.toHaveBeenCalled();
			guard.start();
			guard.start();
			await jest.advanceTimersByTimeAsync(BACKUP_PRIORITY_LIMITS.tickMs);
			expect(enforce).toHaveBeenCalledTimes(1);
			await jest.advanceTimersByTimeAsync(BACKUP_PRIORITY_LIMITS.tickMs);
			expect(enforce).toHaveBeenCalledTimes(2);
			guard.close();
			await jest.advanceTimersByTimeAsync(BACKUP_PRIORITY_LIMITS.tickMs * 3);
			expect(enforce).toHaveBeenCalledTimes(2);
			// Closing twice is harmless.
			guard.close();
		});
	});
});
