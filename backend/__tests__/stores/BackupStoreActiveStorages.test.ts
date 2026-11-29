import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import path from 'path';
import { BackupStore } from '../../src/stores/BackupStore';
import { backups, type NewBackup } from '../../src/db/schema/backups';

describe('BackupStore.activeStorageIds (backup priority)', () => {
	let sqlite: Database.Database, db: ReturnType<typeof drizzle>, store: BackupStore;
	const since = new Date('2026-11-01T10:00:00Z');
	const at = (offsetMs: number) => new Date(since.getTime() + offsetMs);
	const backup = (id: string, patch: Partial<NewBackup> = {}): NewBackup => ({
		id,
		planId: 'plan-01',
		sourceId: 'app-01',
		sourceType: 'device',
		method: 'backup',
		storageId: 'storage-a',
		storagePath: 'application',
		status: 'started',
		inProgress: true,
		createdAt: at(60_000),
		started: at(60_000),
		...patch,
	});
	const active = async () => (await store.activeStorageIds(since)).sort();

	beforeEach(() => {
		sqlite = new Database(':memory:');
		db = drizzle(sqlite);
		migrate(db, { migrationsFolder: path.resolve('drizzle') });
		sqlite.exec(
			"INSERT INTO storages(id,name,credentials,settings) VALUES('storage-a','Example A','{}','{}'),('storage-b','Example B','{}','{}'),('storage-c','Example C','{}','{}');" +
				"INSERT INTO plans(id,title,source_id,source_config,storage_id,storage_path,settings) VALUES('plan-01','Example','app-01','{}','storage-a','application','{}');"
		);
		store = new BackupStore(db as any);
	});
	afterEach(() => sqlite.close());

	it('returns nothing without backups', async () => {
		await expect(store.activeStorageIds(since)).resolves.toEqual([]);
	});

	it('returns the storages of backups in progress within the window, once each', async () => {
		db.insert(backups)
			.values([
				backup('backup-01'),
				backup('backup-02', { started: at(120_000) }),
				backup('backup-03', { storageId: 'storage-b' }),
			])
			.run();
		await expect(active()).resolves.toEqual(['storage-a', 'storage-b']);
	});

	it('counts a backup that started exactly at the start of the window', async () => {
		db.insert(backups)
			.values([backup('backup-01', { started: since, createdAt: at(-3_600_000) })])
			.run();
		await expect(active()).resolves.toEqual(['storage-a']);
	});

	it('ignores a stale backup that is still marked in progress', async () => {
		db.insert(backups)
			.values([
				backup('backup-01', { started: at(-1_000), createdAt: at(-1_000) }),
				backup('backup-02', {
					storageId: 'storage-b',
					started: at(-86_400_000),
					createdAt: at(-86_400_000),
				}),
			])
			.run();
		await expect(active()).resolves.toEqual([]);
	});

	it('ignores completed, failed and unmarked backups', async () => {
		db.insert(backups)
			.values([
				backup('backup-01', { status: 'completed', inProgress: false, success: true }),
				backup('backup-02', {
					storageId: 'storage-b',
					status: 'failed',
					inProgress: false,
					success: false,
				}),
				backup('backup-03', { storageId: 'storage-c', inProgress: null }),
			])
			.run();
		await expect(active()).resolves.toEqual([]);
	});

	it('falls back to the creation time when a backup has not started', async () => {
		db.insert(backups)
			.values([
				backup('backup-01', { started: null, createdAt: at(1_000) }),
				backup('backup-02', { storageId: 'storage-b', started: null, createdAt: at(-1_000) }),
			])
			.run();
		await expect(active()).resolves.toEqual(['storage-a']);
	});

	it('uses the start time over a later creation time', async () => {
		db.insert(backups)
			.values([backup('backup-01', { started: at(-1_000), createdAt: at(1_000) })])
			.run();
		await expect(active()).resolves.toEqual([]);
	});

	it('skips a backup in progress without a storage', async () => {
		db.insert(backups)
			.values([
				backup('backup-01', { storageId: null }),
				backup('backup-02', { storageId: 'storage-b' }),
			])
			.run();
		await expect(store.activeStorageIds(since)).resolves.toEqual(['storage-b']);
	});

	it('counts only in-progress backups when finished ones share the storage', async () => {
		db.insert(backups)
			.values([
				backup('backup-01', { status: 'completed', inProgress: false, success: true }),
				backup('backup-02', { storageId: 'storage-b' }),
				backup('backup-03', { storageId: 'storage-b', status: 'completed', inProgress: false }),
			])
			.run();
		await expect(store.activeStorageIds(since)).resolves.toEqual(['storage-b']);
	});
});
