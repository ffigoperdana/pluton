import { AppError, NotFoundError } from '../utils/AppError';
import type { MinioObjectActivity } from './MinioObjectService';
import type { AttachmentCatalogActivity } from './AttachmentCatalogService';
import type { RecoveryActivity } from './RemoteRepositoryRecoveryService';
import type {
	ManagedReplicationJob,
	ManagedReplicationPlanQueue,
} from '../stores/ManagedReplicationStore';
import type { BackupProgressStats } from '../types/backups';
import { inProgressStage, remoteBackupStages } from '../utils/remoteBackupProgress';

/**
 * The long reads this server runs on repositories, apart from backups, for the
 * Activity panel (docs/BACKUP_PRIORITY.md): MinIO object lists, attachment
 * catalogs, Browse indexes, snapshot comparisons and replication transfers.
 * A person can stop a read, or let one run while a backup uses its storage server.
 * Items carry no path, binding, key or credential: IDs are opaque.
 */
export type ServerActivityKind =
	| 'minio-objects'
	| 'attachment-catalog'
	| 'snapshot-index'
	| 'snapshot-comparison'
	| 'replication';

export type ServerActivity = {
	id: string;
	kind: ServerActivityKind;
	state: 'running' | 'paused';
	label: string;
	progress: string;
	plan: { id: string; name: string } | null;
	backupId: string | null;
	elapsedMs: number;
	runNow: boolean;
	canStop: boolean;
	canRunNow: boolean;
};

/**
 * One plan in the replication queue (docs/ACTIVITY_REPLICATION_QUEUE.md): its copies that wait,
 * run or are uncertain, its place in line and whether it is paused. Storage names only, no path.
 */
export type ReplicationQueueItem = {
	plan: { id: string; name: string };
	/** `paused` wins over the others; `uncertain`: none of its copies runs and one is uncertain. */
	state: 'copying' | 'waiting' | 'uncertain' | 'paused';
	pending: number;
	running: number;
	uncertain: number;
	/** Place in line of a waiting plan (1 runs next); null when copying, paused or not waiting. */
	position: number | null;
	waitingMs: number | null;
	pausedMs: number | null;
	destinations: string[];
};

/** A backup stage the Activity panel names: waiting for the Agent, or an Agent lifecycle stage. */
export type RunningBackupStage = 'queued' | (typeof remoteBackupStages)[number];

/**
 * One backup in progress (docs/ACTIVITY_RUNNING_BACKUPS.md), on this server or on an Agent.
 * Read only: a backup is cancelled from its plan page. Names and counters only, no path,
 * storage, command ID or diagnostics.
 */
export type RunningBackupItem = {
	backupId: string;
	plan: { id: string; name: string } | null;
	/** The device or Agent that runs it, by name; null for this server or an unknown source. */
	source: string | null;
	/** True when this server runs the backup itself. */
	local: boolean;
	/** `queued`: accepted, waiting for its Agent, for example behind another backup there. */
	state: 'queued' | 'running';
	stage: RunningBackupStage;
	attempt: number;
	files: number;
	bytes: number;
	totalFiles: number;
	totalBytes: number;
	elapsedMs: number;
};

/** The columns the Activity panel reads of a backup in progress (BackupStore.listInProgress). */
export type InProgressBackupRow = {
	id: string;
	planId: string | null;
	status: string | null;
	sourceType: string;
	sourceId: string;
	started: Date | null;
	createdAt: Date;
	progressStats: BackupProgressStats | null;
};

/** At most this many backups in progress are listed. */
export const RUNNING_BACKUPS_LIMIT = 50;

export type ServerActivitySources = {
	minio?: {
		activity(): MinioObjectActivity[];
		act(id: string, action: 'stop' | 'run-now'): boolean;
	};
	attachments?: {
		activity(): AttachmentCatalogActivity[];
		act(id: string, action: 'stop' | 'run-now'): boolean;
	};
	recovery?: {
		activity(): RecoveryActivity[];
		act(id: string, action: 'stop' | 'run-now'): Promise<boolean>;
	};
	prepared?: { drop(backupId: string): void };
	replication?: { listRunning(limit?: number): ManagedReplicationJob[] };
	replicationQueue?: {
		queue(): Promise<(ManagedReplicationPlanQueue & { position: number | null })[]>;
	};
	runningBackups?: { listInProgress(limit?: number): Promise<InProgressBackupRow[]> };
	devices?: {
		getById(id: string): Promise<{ name?: string | null; hostname?: string | null } | null>;
	};
	backups: { getById(id: string): Promise<{ planId?: string | null } | null> };
	plans: { getById(id: string): Promise<{ id: string; title?: string | null } | null> };
	storages: { getById(id: string): Promise<{ name?: string | null } | null> };
};

const STAGES = new Set<string>(['queued', ...remoteBackupStages]);
/** A progress counter the panel accepts: a safe non-negative integer, else 0. */
const counter = (value: unknown) =>
	typeof value === 'number' && Number.isFinite(value) && value >= 0
		? Math.min(Math.floor(value), Number.MAX_SAFE_INTEGER)
		: 0;

const PAUSED = 'Paused: a backup or replication is using the same storage server';
const count = (value: number) => value.toLocaleString('en-US');
const bytes = (value: number) => {
	const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
	let amount = value;
	let unit = 0;
	while (amount >= 1024 && unit < units.length - 1) {
		amount /= 1024;
		unit++;
	}
	return `${unit ? amount.toFixed(1) : amount} ${units[unit]}`;
};

const ACTION_ID = /^(minio|attachment|recovery):[A-Za-z0-9-]{8,64}$/;
const QUEUE_ORDER: Record<ReplicationQueueItem['state'], number> = {
	copying: 0,
	waiting: 1,
	uncertain: 2,
	paused: 3,
};

export class ServerActivityService {
	constructor(private readonly sources: ServerActivitySources) {}

	/** Looks each plan up once per list. */
	private planResolver() {
		const plans = new Map<string, Promise<{ id: string; name: string } | null>>();
		return (planId?: string | null) => {
			if (!planId) return Promise.resolve(null);
			let plan = plans.get(planId);
			if (!plan) {
				plan = this.sources.plans
					.getById(planId)
					.then(value => (value ? { id: value.id, name: value.title || value.id } : null))
					.catch(() => null);
				plans.set(planId, plan);
			}
			return plan;
		};
	}

	async list(): Promise<ServerActivity[]> {
		const planOf = this.planResolver();
		const planOfBackup = async (backupId?: string) =>
			backupId
				? planOf((await this.sources.backups.getById(backupId).catch(() => null))?.planId ?? null)
				: null;
		const items: Promise<ServerActivity>[] = [];

		for (const job of this.sources.minio?.activity() || [])
			items.push(
				planOfBackup(job.backupId).then(plan => ({
					id: `minio:${job.id}`,
					kind: 'minio-objects',
					state: job.state,
					label: `MinIO bucket ${job.bucket}`,
					progress:
						job.state === 'paused'
							? `${PAUSED}. It continues with batch ${count(Math.max(job.batch, 1))}${job.batches ? ` of ${count(job.batches)}` : ''} once it ends.`
							: job.phase === 'parsing'
								? `Reading object metadata: ${count(job.parsed)} of ${count(job.metadataFiles)}`
								: job.phase === 'metadata-restore'
									? `Restoring object metadata${job.batches > 1 ? `, batch ${count(job.batch)} of ${count(job.batches)}` : ''}`
									: 'Starting',
					plan,
					backupId: job.backupId,
					elapsedMs: Math.max(0, Date.now() - job.startedAt),
					runNow: job.runNow,
					canStop: true,
					canRunNow: !job.runNow,
				}))
			);

		for (const job of this.sources.attachments?.activity() || [])
			items.push(
				planOfBackup(job.backupId).then(plan => ({
					id: `attachment:${job.id}`,
					kind: 'attachment-catalog',
					state: job.state,
					label: 'Attachment catalog',
					progress:
						job.state === 'paused'
							? `${PAUSED}. It starts again once it ends.`
							: job.phase === 'database-dump'
								? `Reading the database dump: ${bytes(job.dumpBytes)} of ${bytes(job.dumpTotal)}`
								: job.phase === 'filestore-index' || job.phase === 'matching'
									? `Matching ${count(job.attachments)} attachments with the filestore`
									: 'Starting',
					plan,
					backupId: job.backupId,
					elapsedMs: Math.max(0, Date.now() - job.startedAt),
					runNow: job.runNow,
					canStop: true,
					canRunNow: !job.runNow,
				}))
			);

		for (const job of this.sources.recovery?.activity() || [])
			items.push(
				planOfBackup(job.backupId).then(
					(plan): ServerActivity =>
						job.kind === 'snapshot-index'
							? {
									id: `recovery:${job.id}`,
									kind: 'snapshot-index',
									state: 'running',
									label:
										job.source === 'prepared'
											? 'Browse index prepared after a backup'
											: job.source === 'browse'
												? 'Browse index'
												: 'Index for a download or restore',
									progress: `${count(job.entries)} entries indexed${job.inUse ? ' · a download or restore waits for it' : ''}`,
									plan,
									backupId: job.backupId || null,
									elapsedMs: job.elapsedMs,
									runNow: job.runNow,
									canStop: !job.inUse,
									canRunNow: job.source === 'browse' && !job.runNow,
								}
							: {
									id: `recovery:${job.id}`,
									kind: 'snapshot-comparison',
									state: 'running',
									label: 'Snapshot comparison',
									progress: `${count(job.entries)} metadata entries compared`,
									plan,
									backupId: job.backupId,
									elapsedMs: job.elapsedMs,
									runNow: false,
									canStop: true,
									canRunNow: false,
								}
				)
			);

		for (const job of this.sources.replication?.listRunning(50) || [])
			items.push(
				Promise.all([
					planOf(job.planId),
					this.sources.storages.getById(job.destinationStorageId).catch(() => null),
				]).then(([plan, storage]) => ({
					id: `replication:${job.id}`,
					kind: 'replication',
					state: 'running',
					label: storage?.name ? `Replication to ${storage.name}` : 'Replication',
					progress:
						job.attempts > 1
							? `Copying the snapshot to its replica, turn ${job.attempts}. Each turn runs up to 24 h; data already in the replica is not sent again.`
							: 'Copying the snapshot to its replica. Replication runs like a backup.',
					plan,
					backupId: job.backupId,
					elapsedMs: Math.max(0, Date.now() - job.updatedAt),
					runNow: false,
					canStop: false,
					canRunNow: false,
				}))
			);

		return Promise.all(items);
	}

	/**
	 * The replication queue per plan (docs/ACTIVITY_REPLICATION_QUEUE.md): copying first, then the
	 * waiting plans in line, then plans held by an uncertain copy, then paused plans.
	 */
	async replicationQueue(): Promise<ReplicationQueueItem[]> {
		if (!this.sources.replicationQueue) return [];
		const planOf = this.planResolver();
		const storages = new Map<string, Promise<string | null>>();
		const storageName = (id: string) => {
			let name = storages.get(id);
			if (!name) {
				name = this.sources.storages
					.getById(id)
					.then(value => value?.name || null)
					.catch(() => null);
				storages.set(id, name);
			}
			return name;
		};
		const now = Date.now();
		const entries = await this.sources.replicationQueue.queue();
		const items = await Promise.all(
			entries.map(async (entry): Promise<ReplicationQueueItem> => {
				const [plan, names] = await Promise.all([
					planOf(entry.planId),
					Promise.all(entry.destinationStorageIds.slice(0, 4).map(storageName)),
				]);
				const paused = entry.pausedAt !== null;
				return {
					plan: plan || { id: entry.planId, name: entry.planId },
					state: paused
						? 'paused'
						: entry.running
							? 'copying'
							: entry.uncertain
								? 'uncertain'
								: 'waiting',
					pending: entry.pending,
					running: entry.running,
					uncertain: entry.uncertain,
					position: paused || entry.running ? null : entry.position,
					waitingMs: entry.waitingSince === null ? null : Math.max(0, now - entry.waitingSince),
					pausedMs: entry.pausedAt === null ? null : Math.max(0, now - entry.pausedAt),
					destinations: names.filter((name): name is string => !!name),
				};
			})
		);
		return items.sort(
			(a, b) =>
				QUEUE_ORDER[a.state] - QUEUE_ORDER[b.state] ||
				(a.position ?? Infinity) - (b.position ?? Infinity) ||
				(b.waitingMs ?? -1) - (a.waitingMs ?? -1) ||
				(b.pausedMs ?? 0) - (a.pausedMs ?? 0)
		);
	}

	/**
	 * Backups in progress (docs/ACTIVITY_RUNNING_BACKUPS.md): running ones first, then the
	 * queued ones, each oldest first. Read only; nothing here can stop a backup.
	 */
	async runningBackups(): Promise<RunningBackupItem[]> {
		if (!this.sources.runningBackups) return [];
		const planOf = this.planResolver();
		const devices = new Map<string, Promise<string | null>>();
		const deviceName = (id: string) => {
			let name = devices.get(id);
			if (!name) {
				name = (this.sources.devices?.getById(id) ?? Promise.resolve(null))
					.then(value => value?.name || value?.hostname || null)
					.catch(() => null);
				devices.set(id, name);
			}
			return name;
		};
		const now = Date.now();
		const rows = await this.sources.runningBackups.listInProgress(RUNNING_BACKUPS_LIMIT);
		const items = await Promise.all(
			rows.map(async (row): Promise<RunningBackupItem> => {
				const local = row.sourceId === 'main';
				const [plan, source] = await Promise.all([
					planOf(row.planId),
					!local && row.sourceType === 'device' ? deviceName(row.sourceId) : null,
				]);
				const stats = row.progressStats;
				const queued = row.status === 'queued';
				const stage = queued ? 'queued' : inProgressStage(row.status, stats);
				return {
					backupId: row.id,
					plan,
					source,
					local,
					state: queued ? 'queued' : 'running',
					stage: (STAGES.has(stage) ? stage : 'backing-up') as RunningBackupStage,
					attempt: Math.max(1, counter(stats?.remoteAttempt)),
					files: counter(stats?.filesProcessed),
					bytes: counter(stats?.bytesProcessed),
					totalFiles: counter(stats?.total_files_processed),
					totalBytes: counter(stats?.total_bytes_processed),
					elapsedMs: Math.max(0, now - (row.started || row.createdAt).getTime()),
				};
			})
		);
		// Array.prototype.sort is stable: each group keeps the store's oldest-first order.
		return items.sort((a, b) => Number(a.state === 'queued') - Number(b.state === 'queued'));
	}

	/** Stops a read, or lets it run while a backup uses its storage server. */
	async act(id: string, action: 'stop' | 'run-now') {
		if (!ACTION_ID.test(id)) throw new AppError(400, 'Select one activity.');
		const [kind, value] = id.split(':') as [string, string];
		let done = false;
		if (kind === 'minio') done = this.sources.minio?.act(value, action) ?? false;
		else if (kind === 'attachment') done = this.sources.attachments?.act(value, action) ?? false;
		else {
			const job = this.sources.recovery?.activity().find(item => item.id === value);
			// A stopped preparation is not queued again (PreparedSnapshotIndexService).
			if (
				action === 'stop' &&
				job?.kind === 'snapshot-index' &&
				job.source === 'prepared' &&
				job.backupId
			)
				this.sources.prepared?.drop(job.backupId);
			done = job ? ((await this.sources.recovery?.act(value, action)) ?? false) : false;
		}
		if (!done) throw new NotFoundError('This activity has already finished.');
		return { done: true };
	}
}
