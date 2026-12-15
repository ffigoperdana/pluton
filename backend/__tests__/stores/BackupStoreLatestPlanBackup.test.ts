import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import path from 'path';
import { BackupStore } from '../../src/stores/BackupStore';
import { backups } from '../../src/db/schema/backups';

describe('latest plan backup and refused scheduled runs (docs/SCHEDULED_AGENT_OFFLINE.md)', () => {
	let sqlite: Database.Database, db: ReturnType<typeof drizzle>, store: BackupStore;
	const at = new Date('2026-01-01T10:00:10Z');
	beforeEach(() => {
		sqlite = new Database(':memory:');
		db = drizzle(sqlite);
		migrate(db, { migrationsFolder: path.resolve('drizzle') });
		sqlite.exec(
			"INSERT INTO storages(id,name,credentials,settings) VALUES('storage-01','Example','{}','{}');" +
				"INSERT INTO plans(id,title,source_id,source_config,storage_id,storage_path,settings) VALUES('plan-01','Example','app-01','{}','storage-01','application','{}'),('plan-other','Other','app-01','{}','storage-01','application','{}');"
		);
		store = new BackupStore(db as any);
	});
	afterEach(() => sqlite.close());
	const base = (id: string, planId = 'plan-01') => ({
		id,
		planId,
		sourceId: 'app-01',
		sourceType: 'device' as const,
		method: 'backup',
		storageId: 'storage-01',
		storagePath: 'application',
		status: 'completed',
		success: true,
		inProgress: false,
		createdAt: at,
		ended: at,
	});

	test('returns the newest row of the plan by the Date column, with id as tie-breaker', async () => {
		expect(await store.latestPlanBackup('plan-01')).toBeNull();
		db.insert(backups)
			.values([
				base('older'),
				{ ...base('newest-ended'), ended: new Date(at.getTime() + 2000) },
				{ ...base('started-only'), ended: null, started: new Date(at.getTime() + 1000) },
				{ ...base('other-plan', 'plan-other'), ended: new Date(at.getTime() + 9000) },
			])
			.run();
		expect((await store.latestPlanBackup('plan-01'))?.id).toBe('newest-ended');
		db.insert(backups)
			.values({ ...base('zz-tie'), ended: new Date(at.getTime() + 2000) })
			.run();
		expect((await store.latestPlanBackup('plan-01'))?.id).toBe('zz-tie');
	});

	test('a refused run written as failed is a ready backup.failed notification source', async () => {
		const row = await store.create({
			...base('refused'),
			status: 'failed',
			success: false,
			errorMsg: 'Refused (scheduled-dispatch/agent-offline).',
			progressStats: {
				bytesProcessed: 0,
				filesProcessed: 0,
				total_files_processed: 0,
				total_bytes_processed: 0,
				sourceFailure: { failureStage: 'scheduled-dispatch', failureCode: 'agent-offline' },
				missedScheduledRuns: 1,
			},
		});
		expect(row?.progressStats?.missedScheduledRuns).toBe(1);
		expect(
			sqlite.prepare("SELECT ready FROM notification_sources WHERE kind='backup' AND job_id=?").get('refused')
		).toEqual({ ready: 1 });
	});
});
