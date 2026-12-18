import {
	ServerActivityService,
	type InProgressBackupRow,
	type ServerActivity,
	type ServerActivitySources,
} from '../../src/services/ServerActivityService';
import type { MinioObjectActivity } from '../../src/services/MinioObjectService';
import type { AttachmentCatalogActivity } from '../../src/services/AttachmentCatalogService';
import type { RecoveryActivity } from '../../src/services/RemoteRepositoryRecoveryService';
import type { ManagedReplicationJob } from '../../src/stores/ManagedReplicationStore';
import { AppError } from '../../src/utils/AppError';

const NOW = Date.parse('2026-11-01T10:00:00Z');
const PAUSED = 'Paused: a backup or replication is using the same storage server';

/** Values a source keeps on the server; none of them may reach the activity list. */
const PRIVATE = {
	key: '/var/lib/pluton/index/plan-01/backup-01.idx',
	dataDir: '/srv/minio/data/bucket-01',
	sourceStoragePath: 'managed/plan-01/private-path',
	destinationStoragePath: 'replica-bucket/pluton/private-path',
	sourceBindingHash: 'e'.repeat(64),
	destinationFingerprint: 'f'.repeat(64),
	databaseBackupId: 'backup-db-private',
	previousBackupId: 'backup-previous-private',
};

const minioJob = (patch: Partial<MinioObjectActivity> = {}): MinioObjectActivity =>
	({
		id: 'a1b2c3d4e5f60718',
		backupId: 'backup-01',
		bucket: 'bucket-01',
		state: 'running',
		phase: 'parsing',
		batch: 1,
		batches: 1,
		parsed: 1234,
		metadataFiles: 5000,
		startedAt: NOW - 5_000,
		runNow: false,
		key: PRIVATE.key,
		dataDir: PRIVATE.dataDir,
		...patch,
	}) as MinioObjectActivity;

const attachmentJob = (patch: Partial<AttachmentCatalogActivity> = {}): AttachmentCatalogActivity =>
	({
		id: 'b1b2c3d4e5f60718',
		backupId: 'backup-02',
		databaseBackupId: PRIVATE.databaseBackupId,
		state: 'running',
		phase: 'database-dump',
		dumpBytes: 1.5 * 1024 * 1024,
		dumpTotal: 10 * 1024 * 1024,
		attachments: 0,
		startedAt: NOW - 7_000,
		runNow: false,
		key: PRIVATE.key,
		...patch,
	}) as AttachmentCatalogActivity;

const indexJob = (
	patch: Partial<Extract<RecoveryActivity, { kind: 'snapshot-index' }>> = {}
): RecoveryActivity =>
	({
		kind: 'snapshot-index',
		id: 'c1b2c3d4e5f60718c1b2c3d4e5f60718',
		backupId: 'backup-03',
		source: 'browse',
		entries: 12345,
		elapsedMs: 9_000,
		runNow: false,
		inUse: false,
		key: PRIVATE.key,
		...patch,
	}) as RecoveryActivity;

const comparisonJob = (
	patch: Partial<Extract<RecoveryActivity, { kind: 'snapshot-comparison' }>> = {}
): RecoveryActivity =>
	({
		kind: 'snapshot-comparison',
		id: 'd1b2c3d4e5f60718d1b2c3d4e5f60718',
		backupId: 'backup-04',
		previousBackupId: PRIVATE.previousBackupId,
		entries: 2500,
		elapsedMs: 3_000,
		key: PRIVATE.key,
		...patch,
	}) as RecoveryActivity;

const replicationJob = (patch: Partial<ManagedReplicationJob> = {}): ManagedReplicationJob => ({
	id: 'job-01',
	backupId: 'backup-05',
	planId: 'plan-02',
	repositoryId: 'repo-01',
	agentId: 'agent-01',
	sourceStorageId: 'storage-a',
	sourceStoragePath: PRIVATE.sourceStoragePath,
	sourceSnapshotId: 'b'.repeat(64),
	sourceRepositoryConfigId: 'c'.repeat(64),
	sourceTreeId: 'd'.repeat(64),
	sourceBindingHash: PRIVATE.sourceBindingHash,
	replicationId: 'mirror-01',
	destinationStorageId: 'storage-b',
	destinationStoragePath: PRIVATE.destinationStoragePath,
	destinationFingerprint: PRIVATE.destinationFingerprint,
	destinationSnapshotId: null,
	status: 'running',
	ownerToken: 'a'.repeat(64),
	attempts: 1,
	lastErrorCode: null,
	createdAt: NOW - 60_000,
	updatedAt: NOW - 30_000,
	verifiedAt: null,
	...patch,
});

describe('ServerActivityService', () => {
	let minio: MinioObjectActivity[];
	let attachments: AttachmentCatalogActivity[];
	let recovery: RecoveryActivity[];
	let replication: ManagedReplicationJob[];
	let backupPlans: Record<string, string | null | undefined>;
	let planTitles: Record<string, string | null>;
	let sources: {
		minio: { activity: jest.Mock; act: jest.Mock<boolean, [string, 'stop' | 'run-now']> };
		attachments: { activity: jest.Mock; act: jest.Mock<boolean, [string, 'stop' | 'run-now']> };
		recovery: {
			activity: jest.Mock;
			act: jest.Mock<Promise<boolean>, [string, 'stop' | 'run-now']>;
		};
		prepared: { drop: jest.Mock<void, [string]> };
		replication: { listRunning: jest.Mock };
		backups: { getById: jest.Mock };
		plans: { getById: jest.Mock };
		storages: { getById: jest.Mock };
	};
	let service: ServerActivityService;
	const byId = async (items: Promise<ServerActivity[]>) =>
		Object.fromEntries((await items).map(item => [item.id, item]));

	beforeEach(() => {
		jest.spyOn(Date, 'now').mockReturnValue(NOW);
		minio = [];
		attachments = [];
		recovery = [];
		replication = [];
		backupPlans = {
			'backup-01': 'plan-01',
			'backup-02': 'plan-01',
			'backup-03': 'plan-02',
			'backup-04': 'plan-02',
			'backup-05': 'plan-02',
			'backup-orphan': null,
			'backup-gone-plan': 'plan-gone',
			'backup-untitled': 'plan-untitled',
		};
		planTitles = { 'plan-01': 'Odoo production', 'plan-02': 'File server', 'plan-untitled': null };
		sources = {
			minio: {
				activity: jest.fn(() => minio),
				act: jest.fn((_id: string, _action: 'stop' | 'run-now') => true),
			},
			attachments: {
				activity: jest.fn(() => attachments),
				act: jest.fn((_id: string, _action: 'stop' | 'run-now') => true),
			},
			recovery: {
				activity: jest.fn(() => recovery),
				act: jest.fn(async (_id: string, _action: 'stop' | 'run-now') => true),
			},
			prepared: { drop: jest.fn() },
			replication: { listRunning: jest.fn(() => replication) },
			backups: {
				getById: jest.fn(async (id: string) =>
					id in backupPlans ? { planId: backupPlans[id] } : null
				),
			},
			plans: {
				getById: jest.fn(async (id: string) =>
					id in planTitles ? { id, title: planTitles[id] } : null
				),
			},
			storages: {
				getById: jest.fn(async (id: string) =>
					id === 'storage-b' ? { name: 'Replica SFTP' } : null
				),
			},
		};
		service = new ServerActivityService(sources as unknown as ServerActivitySources);
	});

	afterEach(() => jest.restoreAllMocks());

	describe('list', () => {
		it('returns nothing when no source is configured', async () => {
			const bare = new ServerActivityService({
				backups: sources.backups,
				plans: sources.plans,
				storages: sources.storages,
			});
			await expect(bare.list()).resolves.toEqual([]);
		});

		it('describes a running MinIO object list', async () => {
			minio = [minioJob()];
			await expect(service.list()).resolves.toEqual([
				{
					id: 'minio:a1b2c3d4e5f60718',
					kind: 'minio-objects',
					state: 'running',
					label: 'MinIO bucket bucket-01',
					progress: 'Reading object metadata: 1,234 of 5,000',
					plan: { id: 'plan-01', name: 'Odoo production' },
					backupId: 'backup-01',
					elapsedMs: 5_000,
					runNow: false,
					canStop: true,
					canRunNow: true,
				},
			]);
		});

		it.each([
			[
				{ phase: 'metadata-restore', batch: 2, batches: 3 },
				'Restoring object metadata, batch 2 of 3',
			],
			[{ phase: 'metadata-restore', batch: 1, batches: 1 }, 'Restoring object metadata'],
			[{ phase: 'waiting' }, 'Starting'],
			[{ phase: 'backup-priority' }, 'Starting'],
		] as const)('describes MinIO progress %o', async (patch, progress) => {
			minio = [minioJob(patch)];
			expect((await service.list())[0].progress).toBe(progress);
		});

		it.each([
			[{ batch: 3, batches: 10 }, `${PAUSED}. It continues with batch 3 of 10 once it ends.`],
			[{ batch: 0, batches: 0 }, `${PAUSED}. It continues with batch 1 once it ends.`],
			[
				{ batch: 1500, batches: 2000 },
				`${PAUSED}. It continues with batch 1,500 of 2,000 once it ends.`,
			],
		])('explains a paused MinIO list %o', async (patch, progress) => {
			minio = [minioJob({ state: 'paused', phase: 'backup-priority', ...patch })];
			const [item] = await service.list();
			expect(item.state).toBe('paused');
			expect(item.progress).toBe(progress);
		});

		it('offers Run now only while a read does not already run regardless', async () => {
			minio = [minioJob({ runNow: true })];
			attachments = [attachmentJob({ runNow: true })];
			const items = await service.list();
			expect(items.map(item => [item.runNow, item.canRunNow, item.canStop])).toEqual([
				[true, false, true],
				[true, false, true],
			]);
		});

		it('never reports a negative elapsed time', async () => {
			minio = [minioJob({ startedAt: NOW + 60_000 })];
			attachments = [attachmentJob({ startedAt: NOW + 60_000 })];
			replication = [replicationJob({ updatedAt: NOW + 60_000 })];
			expect((await service.list()).map(item => item.elapsedMs)).toEqual([0, 0, 0]);
		});

		it('describes an attachment catalog', async () => {
			attachments = [attachmentJob()];
			await expect(service.list()).resolves.toEqual([
				{
					id: 'attachment:b1b2c3d4e5f60718',
					kind: 'attachment-catalog',
					state: 'running',
					label: 'Attachment catalog',
					progress: 'Reading the database dump: 1.5 MiB of 10.0 MiB',
					plan: { id: 'plan-01', name: 'Odoo production' },
					backupId: 'backup-02',
					elapsedMs: 7_000,
					runNow: false,
					canStop: true,
					canRunNow: true,
				},
			]);
		});

		it.each([
			[
				{ phase: 'database-dump', dumpBytes: 512, dumpTotal: 1023 },
				'Reading the database dump: 512 B of 1023 B',
			],
			[
				{ phase: 'database-dump', dumpBytes: 3 * 1024 ** 3, dumpTotal: 2 * 1024 ** 4 },
				'Reading the database dump: 3.0 GiB of 2.0 TiB',
			],
			[
				{ phase: 'filestore-index', attachments: 1200 },
				'Matching 1,200 attachments with the filestore',
			],
			[{ phase: 'matching', attachments: 7 }, 'Matching 7 attachments with the filestore'],
			[{ phase: 'waiting' }, 'Starting'],
			[{ state: 'paused', phase: 'backup-priority' }, `${PAUSED}. It starts again once it ends.`],
		] as const)('describes attachment progress %o', async (patch, progress) => {
			attachments = [attachmentJob(patch)];
			expect((await service.list())[0].progress).toBe(progress);
		});

		it('describes a Browse index that a person can run now or stop', async () => {
			recovery = [indexJob()];
			await expect(service.list()).resolves.toEqual([
				{
					id: 'recovery:c1b2c3d4e5f60718c1b2c3d4e5f60718',
					kind: 'snapshot-index',
					state: 'running',
					label: 'Browse index',
					progress: '12,345 entries indexed',
					plan: { id: 'plan-02', name: 'File server' },
					backupId: 'backup-03',
					elapsedMs: 9_000,
					runNow: false,
					canStop: true,
					canRunNow: true,
				},
			]);
		});

		it('describes a prepared index, which never offers Run now', async () => {
			recovery = [indexJob({ source: 'prepared' })];
			const [item] = await service.list();
			expect(item).toMatchObject({
				label: 'Browse index prepared after a backup',
				canStop: true,
				canRunNow: false,
			});
		});

		it('does not let a person stop an index that a download or restore waits for', async () => {
			recovery = [indexJob({ source: 'recovery', inUse: true, entries: 1 })];
			const [item] = await service.list();
			expect(item).toMatchObject({
				label: 'Index for a download or restore',
				progress: '1 entries indexed · a download or restore waits for it',
				canStop: false,
				canRunNow: false,
			});
		});

		it('keeps a Browse index in use unstoppable, and hides Run now once it runs regardless', async () => {
			recovery = [indexJob({ inUse: true, runNow: true })];
			const [item] = await service.list();
			expect(item).toMatchObject({ runNow: true, canStop: false, canRunNow: false });
		});

		it('reports an index without a backup as having no backup or plan', async () => {
			recovery = [indexJob({ backupId: undefined })];
			const [item] = await service.list();
			expect(item.backupId).toBeNull();
			expect(item.plan).toBeNull();
			expect(sources.backups.getById).not.toHaveBeenCalled();
		});

		it('describes a snapshot comparison', async () => {
			recovery = [comparisonJob()];
			await expect(service.list()).resolves.toEqual([
				{
					id: 'recovery:d1b2c3d4e5f60718d1b2c3d4e5f60718',
					kind: 'snapshot-comparison',
					state: 'running',
					label: 'Snapshot comparison',
					progress: '2,500 metadata entries compared',
					plan: { id: 'plan-02', name: 'File server' },
					backupId: 'backup-04',
					elapsedMs: 3_000,
					runNow: false,
					canStop: true,
					canRunNow: false,
				},
			]);
		});

		it('shows replication read-only, with the destination storage name', async () => {
			replication = [replicationJob()];
			await expect(service.list()).resolves.toEqual([
				{
					id: 'replication:job-01',
					kind: 'replication',
					state: 'running',
					label: 'Replication to Replica SFTP',
					progress: 'Copying the snapshot to its replica. Replication runs like a backup.',
					plan: { id: 'plan-02', name: 'File server' },
					backupId: 'backup-05',
					elapsedMs: 30_000,
					runNow: false,
					canStop: false,
					canRunNow: false,
				},
			]);
			expect(sources.replication.listRunning).toHaveBeenCalledWith(50);
			// The plan comes from the job itself, not from its backup.
			expect(sources.backups.getById).not.toHaveBeenCalled();
		});

		it('names the turn of a copy that continues after an earlier turn, timed from this turn', async () => {
			replication = [replicationJob({ attempts: 3, updatedAt: NOW - 45_000 })];
			const [item] = await service.list();
			expect(item.progress).toBe(
				'Copying the snapshot to its replica, turn 3. Each turn runs up to 24 h; data already in the replica is not sent again.'
			);
			expect(item.elapsedMs).toBe(45_000);
		});

		it.each([
			['is unknown', () => sources.storages.getById.mockResolvedValue(null)],
			['has no name', () => sources.storages.getById.mockResolvedValue({ name: null })],
			['cannot be read', () => sources.storages.getById.mockRejectedValue(new Error('offline'))],
		])('labels a replication without a name when the destination %s', async (_name, arrange) => {
			arrange();
			replication = [replicationJob()];
			const [item] = await service.list();
			expect(item.label).toBe('Replication');
			expect(item.plan).toEqual({ id: 'plan-02', name: 'File server' });
		});

		it('resolves each plan once per list and again on the next list', async () => {
			minio = [minioJob()];
			attachments = [attachmentJob()];
			recovery = [indexJob(), comparisonJob()];
			replication = [replicationJob()];
			const items = await service.list();
			expect(items.map(item => item.plan?.name)).toEqual([
				'Odoo production',
				'Odoo production',
				'File server',
				'File server',
				'File server',
			]);
			const planCalls = () => sources.plans.getById.mock.calls.map(([id]) => id).sort();
			expect(planCalls()).toEqual(['plan-01', 'plan-02']);
			await service.list();
			expect(planCalls()).toEqual(['plan-01', 'plan-01', 'plan-02', 'plan-02']);
		});

		it('names a plan without a title by its ID', async () => {
			minio = [minioJob({ backupId: 'backup-untitled' })];
			expect((await service.list())[0].plan).toEqual({
				id: 'plan-untitled',
				name: 'plan-untitled',
			});
		});

		it.each([
			['the backup is unknown', 'backup-missing', () => undefined],
			['the backup has no plan', 'backup-orphan', () => undefined],
			['the plan is gone', 'backup-gone-plan', () => undefined],
			[
				'the backup cannot be read',
				'backup-01',
				() => sources.backups.getById.mockRejectedValue(new Error('database unavailable')),
			],
			[
				'the plan cannot be read',
				'backup-01',
				() => sources.plans.getById.mockRejectedValue(new Error('database unavailable')),
			],
		])('reports no plan when %s', async (_name, backupId, arrange) => {
			arrange();
			minio = [minioJob({ backupId })];
			const [item] = await service.list();
			expect(item.plan).toBeNull();
			expect(item.backupId).toBe(backupId);
		});

		it('reports no plan for a replication whose plan is gone', async () => {
			replication = [replicationJob({ planId: 'plan-gone' })];
			expect((await service.list())[0].plan).toBeNull();
		});

		it('carries no index key, path, binding or fingerprint, and only prefixed opaque IDs', async () => {
			minio = [minioJob()];
			attachments = [attachmentJob()];
			recovery = [indexJob({ source: 'prepared' }), comparisonJob()];
			replication = [replicationJob()];
			const items = await service.list();
			const text = JSON.stringify(items);
			for (const value of Object.values(PRIVATE)) expect(text).not.toContain(value);
			expect(text).not.toContain('a'.repeat(64));
			for (const item of items) {
				expect(item.id).toMatch(/^(minio|attachment|recovery|replication):[A-Za-z0-9-]+$/);
				expect(Object.keys(item).sort()).toEqual(
					[
						'backupId',
						'canRunNow',
						'canStop',
						'elapsedMs',
						'id',
						'kind',
						'label',
						'plan',
						'progress',
						'runNow',
						'state',
					].sort()
				);
			}
		});
	});

	describe('replicationQueue', () => {
		type Entry = Awaited<
			ReturnType<NonNullable<ServerActivitySources['replicationQueue']>['queue']>
		>[number];
		const entry = (planId: string, patch: Partial<Entry> = {}): Entry => ({
			planId,
			pending: 1,
			running: 0,
			uncertain: 0,
			waitingSince: NOW - 120_000,
			pausedAt: null,
			destinationStorageIds: ['storage-b'],
			position: null,
			...patch,
		});
		const withQueue = (entries: Entry[]) => {
			const queue = jest.fn(async () => entries);
			return {
				queue,
				service: new ServerActivityService({
					...(sources as unknown as ServerActivitySources),
					replicationQueue: { queue },
				}),
			};
		};

		it('is empty when the server has no replication', async () => {
			await expect(service.replicationQueue()).resolves.toEqual([]);
		});

		it('names each plan and destination, with the copying plan first, then the line, then held and paused plans', async () => {
			planTitles['plan-03'] = 'Database';
			planTitles['plan-04'] = 'Archive';
			const { service: queued } = withQueue([
				entry('plan-03', { position: 2, waitingSince: NOW - 600_000 }),
				entry('plan-04', { pausedAt: NOW - 90_000, pending: 18, position: 3 }),
				entry('plan-01', { running: 1, pending: 2, position: null }),
				entry('plan-02', { position: 1 }),
				entry('plan-untitled', { pending: 0, uncertain: 1, waitingSince: null }),
			]);
			expect(await queued.replicationQueue()).toEqual([
				{
					plan: { id: 'plan-01', name: 'Odoo production' },
					state: 'copying',
					pending: 2,
					running: 1,
					uncertain: 0,
					position: null,
					waitingMs: 120_000,
					pausedMs: null,
					destinations: ['Replica SFTP'],
				},
				expect.objectContaining({
					plan: { id: 'plan-02', name: 'File server' },
					state: 'waiting',
					position: 1,
				}),
				expect.objectContaining({
					plan: { id: 'plan-03', name: 'Database' },
					state: 'waiting',
					position: 2,
					waitingMs: 600_000,
				}),
				expect.objectContaining({
					plan: { id: 'plan-untitled', name: 'plan-untitled' },
					state: 'uncertain',
					waitingMs: null,
				}),
				// A pause wins over a place in line the store still reports.
				expect.objectContaining({
					plan: { id: 'plan-04', name: 'Archive' },
					state: 'paused',
					pending: 18,
					position: null,
					pausedMs: 90_000,
				}),
			]);
		});

		it('keeps a paused plan that is still stopping its copy paused, and never reports a negative time', async () => {
			const { service: queued } = withQueue([
				entry('plan-01', { running: 1, pausedAt: NOW + 5_000, waitingSince: NOW + 5_000 }),
			]);
			expect((await queued.replicationQueue())[0]).toMatchObject({
				state: 'paused',
				pausedMs: 0,
				waitingMs: 0,
			});
		});

		it('resolves each plan and storage once, names a gone plan by its ID and leaves out unnamed storages', async () => {
			sources.storages.getById.mockImplementation(async (id: string) =>
				id === 'storage-b' ? { name: 'Replica SFTP' } : id === 'storage-c' ? { name: '' } : null
			);
			const { service: queued } = withQueue([
				entry('plan-gone', {
					destinationStorageIds: ['storage-b', 'storage-c', 'storage-x'],
					position: 1,
				}),
				entry('plan-02', { destinationStorageIds: ['storage-b'], position: 2 }),
			]);
			const items = await queued.replicationQueue();
			expect(items.map(item => [item.plan, item.destinations])).toEqual([
				[{ id: 'plan-gone', name: 'plan-gone' }, ['Replica SFTP']],
				[{ id: 'plan-02', name: 'File server' }, ['Replica SFTP']],
			]);
			expect(sources.storages.getById.mock.calls.map(call => call[0])).toEqual([
				'storage-b',
				'storage-c',
				'storage-x',
			]);
		});

		it('names at most four destinations, and carries no storage ID, path or fingerprint', async () => {
			sources.storages.getById.mockImplementation(async (id: string) => ({ name: `Name ${id}` }));
			const { service: queued } = withQueue([
				entry('plan-01', {
					destinationStorageIds: ['s-1', 's-2', 's-3', 's-4', 's-5'],
					position: 1,
				}),
			]);
			const [item] = await queued.replicationQueue();
			expect(item.destinations).toEqual(['Name s-1', 'Name s-2', 'Name s-3', 'Name s-4']);
			expect(Object.keys(item).sort()).toEqual(
				[
					'destinations',
					'pausedMs',
					'pending',
					'plan',
					'position',
					'running',
					'state',
					'uncertain',
					'waitingMs',
				].sort()
			);
			const text = JSON.stringify(item);
			for (const value of Object.values(PRIVATE)) expect(text).not.toContain(value);
			expect(text).not.toContain('storageId');
		});

		it('passes a failure of the queue through', async () => {
			const { service: queued, queue } = withQueue([]);
			queue.mockRejectedValueOnce(new Error('database is locked'));
			await expect(queued.replicationQueue()).rejects.toThrow('database is locked');
		});
	});

	describe('runningBackups (docs/ACTIVITY_RUNNING_BACKUPS.md)', () => {
		const row = (id: string, patch: Partial<InProgressBackupRow> = {}): InProgressBackupRow => ({
			id,
			planId: 'plan-01',
			status: 'started',
			sourceType: 'device',
			sourceId: 'agent-01',
			started: new Date(NOW - 240_000),
			createdAt: new Date(NOW - 300_000),
			progressStats: {
				backupStage: 'backing-up',
				remoteAttempt: 1,
				remoteCommandId: 'command-private',
				bytesProcessed: 25_000,
				filesProcessed: 120,
				total_bytes_processed: 50_000,
				total_files_processed: 240,
				sourceFailure: {
					failureStage: 'restic-backup',
					failureCode: 'source-entry-inaccessible',
					paths: [PRIVATE.dataDir],
				} as any,
			},
			...patch,
		});
		const withRows = (rows: InProgressBackupRow[]) => {
			const listInProgress = jest.fn(async (_limit?: number) => rows);
			const devices = {
				getById: jest.fn(async (id: string) =>
					id === 'agent-01'
						? { name: 'app-01', hostname: 'app-01.example.internal' }
						: id === 'agent-02'
							? { name: '', hostname: 'db-01.example.internal' }
							: null
				),
			};
			return {
				listInProgress,
				devices,
				service: new ServerActivityService({
					...(sources as unknown as ServerActivitySources),
					runningBackups: { listInProgress },
					devices,
				}),
			};
		};

		it('is empty when the server has no source of backups in progress', async () => {
			await expect(service.runningBackups()).resolves.toEqual([]);
		});

		it('describes an Agent backup with its plan, Agent, stage and counters', async () => {
			const { service: running, listInProgress } = withRows([row('backup-07')]);
			expect(await running.runningBackups()).toEqual([
				{
					backupId: 'backup-07',
					plan: { id: 'plan-01', name: 'Odoo production' },
					source: 'app-01',
					local: false,
					state: 'running',
					stage: 'backing-up',
					attempt: 1,
					files: 120,
					bytes: 25_000,
					totalFiles: 240,
					totalBytes: 50_000,
					elapsedMs: 240_000,
				},
			]);
			expect(listInProgress).toHaveBeenCalledWith(50);
		});

		it('lists running backups first, then queued ones, each in the order of the store', async () => {
			const { service: running } = withRows([
				row('backup-a', { status: 'queued', progressStats: null }),
				row('backup-b'),
				row('backup-c', { status: 'queued', planId: 'plan-02' }),
				row('backup-d', { planId: 'plan-02' }),
			]);
			const items = await running.runningBackups();
			expect(items.map(item => [item.backupId, item.state, item.stage])).toEqual([
				['backup-b', 'running', 'backing-up'],
				['backup-d', 'running', 'backing-up'],
				['backup-a', 'queued', 'queued'],
				['backup-c', 'queued', 'queued'],
			]);
		});

		it('names a backup this server runs as local, without looking up a device', async () => {
			const { service: running, devices } = withRows([
				row('backup-local', { sourceId: 'main', progressStats: null }),
			]);
			expect((await running.runningBackups())[0]).toMatchObject({
				local: true,
				source: null,
				state: 'running',
				stage: 'backing-up',
				attempt: 1,
				files: 0,
				bytes: 0,
			});
			expect(devices.getById).not.toHaveBeenCalled();
		});

		it('falls back to the hostname, and to no name for an unknown or failing device', async () => {
			const { service: running, devices } = withRows([
				row('backup-1', { sourceId: 'agent-02' }),
				row('backup-2', { sourceId: 'agent-gone' }),
				row('backup-3', { sourceId: 'agent-broken' }),
				row('backup-4', { sourceType: 'storage', sourceId: 'storage-a' }),
			]);
			devices.getById.mockImplementation(async (id: string) => {
				if (id === 'agent-broken') throw new Error('database is locked');
				return id === 'agent-02' ? { name: '', hostname: 'db-01.example.internal' } : null;
			});
			const items = await running.runningBackups();
			expect(items.map(item => item.source)).toEqual(['db-01.example.internal', null, null, null]);
			expect(devices.getById.mock.calls.map(call => call[0])).toEqual([
				'agent-02',
				'agent-gone',
				'agent-broken',
			]);
		});

		it('maps a legacy lifecycle stage, and reports an unknown stage as backing up', async () => {
			const { service: running } = withRows([
				row('backup-legacy', {
					progressStats: { lifecycleStage: 'database-dump-started' } as any,
				}),
				row('backup-odd', { progressStats: { backupStage: 'rm -rf /' } as any }),
				row('backup-db', { progressStats: { backupStage: 'dumping-database' } as any }),
			]);
			expect((await running.runningBackups()).map(item => item.stage)).toEqual([
				'dumping-database',
				'backing-up',
				'dumping-database',
			]);
		});

		it('reports bad counters as zero, a retried command by its attempt and never a negative time', async () => {
			const { service: running } = withRows([
				row('backup-07', {
					started: null,
					createdAt: new Date(NOW + 5_000),
					progressStats: {
						remoteAttempt: 3,
						bytesProcessed: -1,
						filesProcessed: Number.NaN,
						total_bytes_processed: Number.POSITIVE_INFINITY,
						total_files_processed: 12.7,
					} as any,
				}),
				row('backup-08', {
					progressStats: { bytesProcessed: 2 ** 60, filesProcessed: '12' } as any,
				}),
			]);
			const [bad, huge] = await running.runningBackups();
			expect(bad).toMatchObject({
				attempt: 3,
				bytes: 0,
				files: 0,
				totalBytes: 0,
				totalFiles: 12,
				elapsedMs: 0,
			});
			expect(huge).toMatchObject({ attempt: 1, bytes: Number.MAX_SAFE_INTEGER, files: 0 });
		});

		it('resolves each plan and device once, and names a gone or untitled plan as the other lists do', async () => {
			const { service: running, devices } = withRows([
				row('backup-1'),
				row('backup-2'),
				row('backup-3', { planId: 'plan-gone' }),
				row('backup-4', { planId: 'plan-untitled' }),
				row('backup-5', { planId: null }),
			]);
			const items = await running.runningBackups();
			expect(items.map(item => item.plan)).toEqual([
				{ id: 'plan-01', name: 'Odoo production' },
				{ id: 'plan-01', name: 'Odoo production' },
				null,
				{ id: 'plan-untitled', name: 'plan-untitled' },
				null,
			]);
			expect(sources.plans.getById.mock.calls.map(call => call[0])).toEqual([
				'plan-01',
				'plan-gone',
				'plan-untitled',
			]);
			expect(devices.getById).toHaveBeenCalledTimes(1);
		});

		it('carries no command ID, diagnostics, path or other private value', async () => {
			const { service: running } = withRows([row('backup-07')]);
			const [item] = await running.runningBackups();
			expect(Object.keys(item).sort()).toEqual(
				[
					'attempt',
					'backupId',
					'bytes',
					'elapsedMs',
					'files',
					'local',
					'plan',
					'source',
					'stage',
					'state',
					'totalBytes',
					'totalFiles',
				].sort()
			);
			const text = JSON.stringify(item);
			for (const value of [
				...Object.values(PRIVATE),
				'command-private',
				'source-entry-inaccessible',
				'app-01.example.internal',
				'agent-01',
			])
				expect(text).not.toContain(value);
		});

		it('passes a failure of the store through', async () => {
			const { service: running, listInProgress } = withRows([]);
			listInProgress.mockRejectedValueOnce(new Error('database is locked'));
			await expect(running.runningBackups()).rejects.toThrow('database is locked');
		});
	});

	describe('act', () => {
		it.each([
			'',
			'minio',
			'minio:',
			'minio:short',
			`minio:${'a'.repeat(65)}`,
			'minio:abcd/../efgh',
			'minio:abcdefgh:extra',
			'minio:abcdefgh ',
			'replication:job-0001',
			'other:abcdefgh',
			'MINIO:abcdefgh',
			'attachment:abc_defgh',
		])('refuses the malformed ID %p with 400', async id => {
			const failure = await service.act(id, 'stop').catch(error => error);
			expect(failure).toBeInstanceOf(AppError);
			expect(failure.statusCode).toBe(400);
			expect(sources.minio.act).not.toHaveBeenCalled();
			expect(sources.attachments.act).not.toHaveBeenCalled();
			expect(sources.recovery.act).not.toHaveBeenCalled();
			expect(sources.prepared.drop).not.toHaveBeenCalled();
		});

		it.each(['stop', 'run-now'] as const)('routes %s of a MinIO list', async action => {
			await expect(service.act('minio:a1b2c3d4e5f60718', action)).resolves.toEqual({ done: true });
			expect(sources.minio.act).toHaveBeenCalledWith('a1b2c3d4e5f60718', action);
			expect(sources.attachments.act).not.toHaveBeenCalled();
			expect(sources.recovery.act).not.toHaveBeenCalled();
		});

		it.each(['stop', 'run-now'] as const)('routes %s of an attachment catalog', async action => {
			await expect(service.act('attachment:b1b2c3d4e5f60718', action)).resolves.toEqual({
				done: true,
			});
			expect(sources.attachments.act).toHaveBeenCalledWith('b1b2c3d4e5f60718', action);
			expect(sources.minio.act).not.toHaveBeenCalled();
			expect(sources.recovery.act).not.toHaveBeenCalled();
		});

		it.each(['stop', 'run-now'] as const)('routes %s of a Browse index', async action => {
			recovery = [indexJob()];
			await expect(
				service.act('recovery:c1b2c3d4e5f60718c1b2c3d4e5f60718', action)
			).resolves.toEqual({ done: true });
			expect(sources.recovery.act).toHaveBeenCalledWith('c1b2c3d4e5f60718c1b2c3d4e5f60718', action);
			expect(sources.prepared.drop).not.toHaveBeenCalled();
			expect(sources.minio.act).not.toHaveBeenCalled();
		});

		it('routes a stop of a snapshot comparison without dropping a preparation', async () => {
			recovery = [comparisonJob()];
			await service.act('recovery:d1b2c3d4e5f60718d1b2c3d4e5f60718', 'stop');
			expect(sources.recovery.act).toHaveBeenCalledWith('d1b2c3d4e5f60718d1b2c3d4e5f60718', 'stop');
			expect(sources.prepared.drop).not.toHaveBeenCalled();
		});

		it('drops a stopped prepared index from its queue before stopping it', async () => {
			recovery = [indexJob({ source: 'prepared' })];
			await expect(
				service.act('recovery:c1b2c3d4e5f60718c1b2c3d4e5f60718', 'stop')
			).resolves.toEqual({ done: true });
			expect(sources.prepared.drop).toHaveBeenCalledWith('backup-03');
			expect(sources.prepared.drop.mock.invocationCallOrder[0]).toBeLessThan(
				sources.recovery.act.mock.invocationCallOrder[0]
			);
		});

		it('does not drop a prepared index for Run now or without a backup', async () => {
			recovery = [indexJob({ source: 'prepared' })];
			await service.act('recovery:c1b2c3d4e5f60718c1b2c3d4e5f60718', 'run-now');
			recovery = [indexJob({ source: 'prepared', backupId: undefined })];
			await service.act('recovery:c1b2c3d4e5f60718c1b2c3d4e5f60718', 'stop');
			expect(sources.prepared.drop).not.toHaveBeenCalled();
			expect(sources.recovery.act).toHaveBeenCalledTimes(2);
		});

		it('stops a prepared index even when no preparation queue is configured', async () => {
			const { prepared: _prepared, ...rest } = sources;
			service = new ServerActivityService(rest as unknown as ServerActivitySources);
			recovery = [indexJob({ source: 'prepared' })];
			await expect(
				service.act('recovery:c1b2c3d4e5f60718c1b2c3d4e5f60718', 'stop')
			).resolves.toEqual({ done: true });
		});

		it.each([
			['minio:a1b2c3d4e5f60718', () => sources.minio.act.mockReturnValue(false)],
			['attachment:b1b2c3d4e5f60718', () => sources.attachments.act.mockReturnValue(false)],
			[
				'recovery:c1b2c3d4e5f60718c1b2c3d4e5f60718',
				() => {
					recovery = [indexJob()];
					sources.recovery.act.mockResolvedValue(false);
				},
			],
		])('answers 404 when %s has already finished', async (id, arrange) => {
			arrange();
			const failure = await service.act(id, 'stop').catch(error => error);
			expect(failure).toBeInstanceOf(AppError);
			expect(failure.message).toBe('This activity has already finished.');
			expect(failure.statusCode).toBe(404);
		});

		it('answers 404 for a recovery activity that no longer exists, without acting', async () => {
			recovery = [indexJob()];
			const failure = await service.act('recovery:ffffffffffffffff', 'stop').catch(error => error);
			expect(failure).toBeInstanceOf(AppError);
			expect(failure.statusCode).toBe(404);
			expect(failure.message).toBe('This activity has already finished.');
			expect(sources.recovery.act).not.toHaveBeenCalled();
			expect(sources.prepared.drop).not.toHaveBeenCalled();
		});

		it.each(['minio:a1b2c3d4e5f60718', 'attachment:b1b2c3d4e5f60718', 'recovery:c1b2c3d4e5f60718'])(
			'answers 404 for %s when its source is not configured',
			async id => {
				const bare = new ServerActivityService({
					backups: sources.backups,
					plans: sources.plans,
					storages: sources.storages,
				});
				await expect(bare.act(id, 'stop')).rejects.toMatchObject({ statusCode: 404 });
			}
		);

		it('passes on a failure of the recovery source', async () => {
			recovery = [indexJob()];
			sources.recovery.act.mockRejectedValue(new Error('index cache unavailable'));
			await expect(
				service.act('recovery:c1b2c3d4e5f60718c1b2c3d4e5f60718', 'stop')
			).rejects.toThrow('index cache unavailable');
		});
	});
});
