import { AppError, NotFoundError } from '../utils/AppError';
import type { MinioObjectActivity } from './MinioObjectService';
import type { AttachmentCatalogActivity } from './AttachmentCatalogService';
import type { RecoveryActivity } from './RemoteRepositoryRecoveryService';
import type { ManagedReplicationJob } from '../stores/ManagedReplicationStore';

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
	backups: { getById(id: string): Promise<{ planId?: string | null } | null> };
	plans: { getById(id: string): Promise<{ id: string; title?: string | null } | null> };
	storages: { getById(id: string): Promise<{ name?: string | null } | null> };
};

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

export class ServerActivityService {
	constructor(private readonly sources: ServerActivitySources) {}

	async list(): Promise<ServerActivity[]> {
		const plans = new Map<string, Promise<{ id: string; name: string } | null>>();
		const planOf = (planId?: string | null) => {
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
