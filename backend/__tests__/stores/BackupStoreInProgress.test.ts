import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import path from 'path';
import { BackupStore } from '../../src/stores/BackupStore';
import { backups } from '../../src/db/schema/backups';

describe('backups in progress for the Activity panel (docs/ACTIVITY_RUNNING_BACKUPS.md)', () => {
	let sqlite: Database.Database, db: ReturnType<typeof drizzle>, store: BackupStore;
	const at = new Date('2026-01-01T10:00:00Z');
	const later = (seconds: number) => new Date(at.getTime() + seconds * 1000);
	beforeEach(() => {
		sqlite = new Database(':memory:');
		db = drizzle(sqlite);
		migrate(db, { migrationsFolder: path.resolve('drizzle') });
		sqlite.exec(
			"INSERT INTO storages(id,name,credentials,settings) VALUES('storage-01','Example','{}','{}');" +
				"INSERT INTO plans(id,title,source_id,source_config,storage_id,storage_path,settings) VALUES('plan-01','Example','app-01','{}','storage-01','application','{}');"
		);
		store = new BackupStore(db as any);
	});
	afterEach(() => sqlite.close());
	const base = (id: string) => ({
		id,
		planId: 'plan-01',
		sourceId: 'app-01',
		sourceType: 'device' as const,
		method: 'backup',
		storageId: 'storage-01',
		storagePath: 'private/application-path',
		sourceConfig: { includes: ['/srv/example-app'], excludes: [] },
		errorMsg: 'private error text',
		status: 'started',
		inProgress: true,
		createdAt: at,
	});

	test('lists only rows in progress, oldest first by start (or creation), with id as tie-breaker', async () => {
		expect(await store.listInProgress()).toEqual([]);
		db.insert(backups)
			.values([
				{ ...base('newest'), started: later(30) },
				{ ...base('queued'), status: 'queued', createdAt: later(10) },
				{ ...base('oldest'), started: later(5) },
				{ ...base('tie-b'), started: later(20) },
				{ ...base('tie-a'), started: later(20) },
				{ ...base('done'), inProgress: false, status: 'completed', started: later(1) },
				{ ...base('unset'), inProgress: null as any, started: later(2) },
			])
			.run();
		expect((await store.listInProgress()).map(row => row.id)).toEqual([
			'oldest',
			'queued',
			'tie-a',
			'tie-b',
			'newest',
		]);
	});

	test('reads only the columns the panel needs, and honours the limit', async () => {
		db.insert(backups)
			.values([
				{
					...base('backup-01'),
					started: later(1),
					progressStats: {
						backupStage: 'backing-up',
						bytesProcessed: 10,
						filesProcessed: 2,
						total_bytes_processed: 20,
						total_files_processed: 4,
					},
				},
				{ ...base('backup-02'), started: later(2) },
			])
			.run();
		const rows = await store.listInProgress(1);
		expect(rows).toHaveLength(1);
		expect(Object.keys(rows[0]).sort()).toEqual(
			[
				'createdAt',
				'id',
				'planId',
				'progressStats',
				'sourceId',
				'sourceType',
				'started',
				'status',
			].sort()
		);
		expect(rows[0]).toMatchObject({
			id: 'backup-01',
			planId: 'plan-01',
			status: 'started',
			started: later(1),
			progressStats: { backupStage: 'backing-up', filesProcessed: 2 },
		});
		const text = JSON.stringify(rows);
		for (const value of ['private/application-path', '/srv/example-app', 'private error text'])
			expect(text).not.toContain(value);
	});
});
