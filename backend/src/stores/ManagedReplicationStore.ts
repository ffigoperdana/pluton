import type Database from 'better-sqlite3';
import { AppError } from '../utils/AppError';
import { assertReplicaNotPlanOwned } from '../utils/managedReplicationPolicy';
import { assertExportRepositoryScope } from '../utils/managedExport/NamespaceReservation';

export type ManagedReplicationStatus =
	| 'pending'
	| 'running'
	| 'completed'
	| 'failed'
	| 'uncertain'
	| 'cancelled';
export type ManagedReplicationJob = {
	id: string;
	backupId: string;
	planId: string;
	repositoryId: string;
	agentId: string;
	sourceStorageId: string;
	sourceStoragePath: string;
	sourceSnapshotId: string;
	sourceRepositoryConfigId: string;
	sourceTreeId: string;
	sourceBindingHash: string;
	replicationId: string;
	destinationStorageId: string;
	destinationStoragePath: string;
	destinationFingerprint: string;
	destinationSnapshotId: string | null;
	status: ManagedReplicationStatus;
	ownerToken: string | null;
	attempts: number;
	lastErrorCode: string | null;
	createdAt: number;
	updatedAt: number;
	verifiedAt: number | null;
	/**
	 * 1 when the replica holds the original snapshot and the primary holds the copy: after a
	 * primary promotion (docs/PRIMARY_PROMOTION.md) or a failover copy-back.
	 */
	destinationOriginal?: number;
};
export type ManagedReplicationEnqueue = Omit<
	ManagedReplicationJob,
	| 'destinationOriginal'
	| 'destinationSnapshotId'
	| 'status'
	| 'ownerToken'
	| 'attempts'
	| 'lastErrorCode'
	| 'updatedAt'
	| 'verifiedAt'
>;
export type ManagedReplicationDestination = {
	fingerprint: string;
	planId: string;
	replicationId: string;
	sourceRepositoryId: string;
	destinationStorageId: string;
	destinationStoragePath: string;
	destinationAuthority: string;
	destinationPrefix: string;
	initState: 'uninitialized' | 'initializing' | 'ready' | 'uncertain' | 'detached';
	actualRepositoryId: string | null;
	createdAt: number;
};
/** One plan in the replication queue of the Activity panel (docs/ACTIVITY_REPLICATION_QUEUE.md). */
export type ManagedReplicationPlanQueue = {
	planId: string;
	pending: number;
	running: number;
	uncertain: number;
	/** When the plan's longest-waiting pending job was queued or queued again; null without one. */
	waitingSince: number | null;
	pausedAt: number | null;
	destinationStorageIds: string[];
};
export type DestinationBinding = Omit<
	ManagedReplicationDestination,
	'fingerprint' | 'initState' | 'actualRepositoryId' | 'createdAt'
> & { destinationFingerprint: string };
const decode = <T>(raw: unknown): T | null =>
	raw
		? (Object.fromEntries(
				Object.entries(raw as object).map(([key, value]) => [
					key.replace(/_([a-z])/g, (_all, letter: string) => letter.toUpperCase()),
					value,
				])
			) as T)
		: null;
const busy = () =>
	new AppError(
		409,
		'Managed replication is pending, active or uncertain. Resolve it before changing or removing its resources.'
	);
const fullId = (value: string) => /^[a-f0-9]{64}$/.test(value);
/** A job of a paused plan (docs/REPLICATION_PAUSE.md) stays pending and is never claimed. */
const NOT_PAUSED = 'plan_id NOT IN (SELECT plan_id FROM managed_replication_pauses)';

/** SQLite CAS, immutable bindings and an execution slot shared by every process. No timed lease takeover. */
export class ManagedReplicationStore {
	constructor(private readonly sqlite: Database.Database) {}
	/** A replication transfer is executing now (pending jobs waiting to retry do not count). */
	hasRunningJob(): boolean {
		return !!this.sqlite
			.prepare("SELECT 1 FROM managed_replication_jobs WHERE status='running' LIMIT 1")
			.get();
	}
	/** Source and destination storages of the running transfers (docs/BACKUP_PRIORITY.md). */
	runningStorageIds(): string[] {
		const rows = this.sqlite
			.prepare(
				"SELECT source_storage_id AS source, destination_storage_id AS destination FROM managed_replication_jobs WHERE status='running' LIMIT 256"
			)
			.all() as { source: string; destination: string }[];
		return rows.flatMap(row => [row.source, row.destination]);
	}
	/** The running transfers, newest first, for the activity list. */
	listRunning(limit = 50): ManagedReplicationJob[] {
		return this.sqlite
			.prepare(
				"SELECT * FROM managed_replication_jobs WHERE status='running' ORDER BY updated_at DESC, id LIMIT ?"
			)
			.all(limit)
			.map(row => decode<ManagedReplicationJob>(row)!);
	}
	getById(id: string) {
		return decode<ManagedReplicationJob>(
			this.sqlite.prepare('SELECT * FROM managed_replication_jobs WHERE id=?').get(id)
		);
	}
	listByBackup(backupId: string) {
		return this.sqlite
			.prepare('SELECT * FROM managed_replication_jobs WHERE backup_id=? ORDER BY created_at,id')
			.all(backupId)
			.map(row => decode<ManagedReplicationJob>(row)!);
	}
	/**
	 * Longest-waiting first within a plan, so a requeued or retried job waits behind that plan's
	 * other queued jobs. Across plans the oldest waiting job of every plan comes before the second
	 * job of any plan, so a plan with many queued backups cannot fill the whole list.
	 */
	listRunnable() {
		return this.sqlite
			.prepare(
				`SELECT j.* FROM managed_replication_jobs j JOIN (
					SELECT id, ROW_NUMBER() OVER (PARTITION BY plan_id ORDER BY updated_at,created_at,id) AS plan_rank
					FROM managed_replication_jobs WHERE status='pending' AND ${NOT_PAUSED}
				) queue ON queue.id=j.id
				ORDER BY queue.plan_rank,j.updated_at,j.created_at,j.id LIMIT 100`
			)
			.all()
			.map(row => decode<ManagedReplicationJob>(row)!);
	}
	/** Holds the plan's jobs back from the next claim. Pausing twice keeps the first time. */
	pausePlan(planId: string): number {
		this.sqlite
			.prepare('INSERT OR IGNORE INTO managed_replication_pauses(plan_id,paused_at) VALUES(?,?)')
			.run(planId, Date.now());
		return this.pausedAt(planId)!;
	}
	/** Lets the plan's jobs be claimed again; false when the plan was not paused. */
	resumePlan(planId: string): boolean {
		return !!this.sqlite
			.prepare('DELETE FROM managed_replication_pauses WHERE plan_id=?')
			.run(planId).changes;
	}
	/**
	 * Every plan with a replica copy pending, running or uncertain, and every paused plan, for the
	 * Activity panel. At most `limit` plans: running first, then the longest waiting.
	 */
	queueByPlan(limit = 100): ManagedReplicationPlanQueue[] {
		const rows = this.sqlite
			.prepare(
				`WITH queue AS (
					SELECT plan_id,
						SUM(status='pending') AS pending,
						SUM(status='running') AS running,
						SUM(status='uncertain') AS uncertain,
						MIN(CASE WHEN status='pending' THEN updated_at END) AS waiting_since
					FROM managed_replication_jobs WHERE status IN ('pending','running','uncertain') GROUP BY plan_id
				), plans AS (
					SELECT plan_id FROM queue UNION SELECT plan_id FROM managed_replication_pauses
				)
				SELECT plans.plan_id, COALESCE(queue.pending,0) AS pending, COALESCE(queue.running,0) AS running,
					COALESCE(queue.uncertain,0) AS uncertain, queue.waiting_since, pauses.paused_at
				FROM plans
				LEFT JOIN queue ON queue.plan_id=plans.plan_id
				LEFT JOIN managed_replication_pauses pauses ON pauses.plan_id=plans.plan_id
				ORDER BY running DESC, waiting_since IS NULL, waiting_since, plans.plan_id LIMIT ?`
			)
			.all(limit)
			.map(row => decode<Omit<ManagedReplicationPlanQueue, 'destinationStorageIds'>>(row)!);
		if (!rows.length) return [];
		const destinations = this.sqlite
			.prepare(
				`SELECT DISTINCT plan_id AS planId, destination_storage_id AS storageId FROM managed_replication_jobs
				WHERE status IN ('pending','running','uncertain') AND plan_id IN (${rows.map(() => '?').join(',')})
				ORDER BY destination_storage_id`
			)
			.all(...rows.map(row => row.planId)) as { planId: string; storageId: string }[];
		return rows.map(row => ({
			...row,
			destinationStorageIds: destinations
				.filter(item => item.planId === row.planId)
				.map(item => item.storageId),
		}));
	}
	pausedAt(planId: string): number | null {
		const row = this.sqlite
			.prepare('SELECT paused_at FROM managed_replication_pauses WHERE plan_id=?')
			.get(planId) as { paused_at: number } | undefined;
		return row?.paused_at ?? null;
	}
	getDestination(fingerprint: string) {
		return decode<ManagedReplicationDestination>(
			this.sqlite
				.prepare('SELECT * FROM managed_replication_destinations WHERE fingerprint=?')
				.get(fingerprint)
		);
	}
	listDestinations() {
		return this.sqlite
			.prepare('SELECT * FROM managed_replication_destinations')
			.all()
			.map(row => decode<ManagedReplicationDestination>(row)!);
	}
	hasBlockingPlan(planId: string) {
		return !!this.sqlite
			.prepare(
				"SELECT 1 FROM managed_replication_jobs WHERE plan_id=? AND status IN ('pending','running','uncertain') LIMIT 1"
			)
			.get(planId);
	}
	hasBlockingBackup(backupId: string) {
		return !!this.sqlite
			.prepare(
				"SELECT 1 FROM managed_replication_jobs WHERE backup_id=? AND status IN ('pending','running','uncertain') LIMIT 1"
			)
			.get(backupId);
	}
	assertPlanIdle(planId: string) {
		if (!this.hasBlockingPlan(planId)) return;
		// A pause keeps the plan's jobs pending, so say how to get out of it.
		if (this.pausedAt(planId) !== null)
			throw new AppError(
				409,
				'Replication of this plan is paused while replica copies still wait. Resume Replication and let them finish before changing or removing the plan.'
			);
		throw busy();
	}
	assertBackupIdle(backupId: string) {
		if (this.hasBlockingBackup(backupId)) throw busy();
	}
	reserveDestination(binding: DestinationBinding): ManagedReplicationDestination {
		return this.sqlite
			.transaction(() => {
				assertReplicaNotPlanOwned(this.sqlite, {
					planId: binding.planId,
					authority: binding.destinationAuthority,
					prefix: binding.destinationPrefix,
				});
				assertExportRepositoryScope(this.sqlite, {
					authority: binding.destinationAuthority,
					prefix: binding.destinationPrefix,
				});
				const old = this.getDestination(binding.destinationFingerprint);
				if (old) {
					if (
						old.planId !== binding.planId ||
						old.replicationId !== binding.replicationId ||
						old.sourceRepositoryId !== binding.sourceRepositoryId ||
						old.destinationStorageId !== binding.destinationStorageId ||
						old.destinationStoragePath !== binding.destinationStoragePath ||
						old.initState === 'detached'
					)
						throw new AppError(409, 'Replica repository ownership changed.');
					return old;
				}
				if (
					!fullId(binding.destinationFingerprint) ||
					!binding.destinationAuthority ||
					!binding.destinationPrefix ||
					binding.destinationPrefix.split('/').some(part => part === '..' || part === '')
				)
					throw new AppError(400, 'Invalid replica repository identity.');
				for (const other of this.listDestinations())
					if (
						other.destinationAuthority === binding.destinationAuthority &&
						(other.destinationPrefix === binding.destinationPrefix ||
							other.destinationPrefix.startsWith(binding.destinationPrefix + '/') ||
							binding.destinationPrefix.startsWith(other.destinationPrefix + '/'))
					)
						throw new AppError(
							409,
							'Replica repository prefix overlaps an existing or retained destination.'
						);
				this.sqlite
					.prepare(
						`INSERT INTO managed_replication_destinations(fingerprint,plan_id,replication_id,source_repository_id,destination_storage_id,destination_storage_path,destination_authority,destination_prefix,created_at) VALUES(?,?,?,?,?,?,?,?,?)`
					)
					.run(
						binding.destinationFingerprint,
						binding.planId,
						binding.replicationId,
						binding.sourceRepositoryId,
						binding.destinationStorageId,
						binding.destinationStoragePath,
						binding.destinationAuthority,
						binding.destinationPrefix,
						Date.now()
					);
				return this.getDestination(binding.destinationFingerprint)!;
			})
			.immediate();
	}
	enqueue(input: ManagedReplicationEnqueue): ManagedReplicationJob {
		return this.sqlite
			.transaction(() => {
				if (
					![
						input.sourceSnapshotId,
						input.sourceRepositoryConfigId,
						input.sourceTreeId,
						input.sourceBindingHash,
						input.destinationFingerprint,
					].every(fullId)
				)
					throw new AppError(
						409,
						'Replication requires verified full source and destination identity.'
					);
				const valid = this.sqlite
					.prepare(
						`SELECT 1 FROM backups b JOIN plans p ON p.id=b.plan_id JOIN remote_managed_repositories r ON r.plan_id=p.id JOIN agent_identities a ON a.agent_id=r.agent_id WHERE b.id=? AND p.id=? AND r.id=? AND r.agent_id=? AND a.device_id=p.source_id AND a.revoked_at IS NULL AND r.initialized_at IS NOT NULL AND p.storage_id=r.storage_id AND p.storage_path=r.storage_path AND p.method='backup' AND b.method='backup' AND p.source_type='device' AND b.source_type=p.source_type AND b.encryption=1 AND b.source_id=p.source_id AND b.storage_id=r.storage_id AND b.storage_path=r.storage_path AND r.storage_id=? AND r.storage_path=? AND b.status='completed' AND b.success=1 AND coalesce(b.in_progress,0)=0 AND json_valid(b.completion_stats) AND json_extract(b.completion_stats,'$.snapshot_id')=?`
					)
					.get(
						input.backupId,
						input.planId,
						input.repositoryId,
						input.agentId,
						input.sourceStorageId,
						input.sourceStoragePath,
						input.sourceSnapshotId
					);
				if (!valid) throw new AppError(409, 'Completed backup source binding is no longer valid.');
				const destination = this.getDestination(input.destinationFingerprint);
				if (
					!destination ||
					destination.planId !== input.planId ||
					destination.replicationId !== input.replicationId ||
					destination.initState === 'detached'
				)
					throw new AppError(409, 'Replica destination is not reserved for this plan.');
				const old = decode<ManagedReplicationJob>(
					this.sqlite
						.prepare(
							'SELECT * FROM managed_replication_jobs WHERE backup_id=? AND replication_id=?'
						)
						.get(input.backupId, input.replicationId)
				);
				if (old) {
					for (const key of Object.keys(input) as (keyof ManagedReplicationEnqueue)[])
						if (!['id', 'createdAt'].includes(key) && old[key] !== input[key])
							throw new AppError(409, 'Replication immutable binding changed.');
					return old;
				}
				const keys: (keyof ManagedReplicationEnqueue)[] = [
					'id',
					'backupId',
					'planId',
					'repositoryId',
					'agentId',
					'sourceStorageId',
					'sourceStoragePath',
					'sourceSnapshotId',
					'sourceRepositoryConfigId',
					'sourceTreeId',
					'sourceBindingHash',
					'replicationId',
					'destinationStorageId',
					'destinationStoragePath',
					'destinationFingerprint',
					'createdAt',
				];
				const columns = keys.map(key =>
					key.replace(/[A-Z]/g, letter => '_' + letter.toLowerCase())
				);
				this.sqlite
					.prepare(
						`INSERT INTO managed_replication_jobs(${columns.join(',')},updated_at) VALUES(${keys.map(() => '?').join(',')},?)`
					)
					.run(...keys.map(key => input[key as keyof ManagedReplicationEnqueue]), Date.now());
				return this.getById(input.id)!;
			})
			.immediate();
	}
	claim(id: string, ownerToken: string): ManagedReplicationJob | null {
		return this.sqlite
			.transaction(() => {
				if (!/^[a-f0-9]{48,64}$/.test(ownerToken))
					throw new AppError(400, 'Invalid executor token.');
				if (
					this.sqlite
						.prepare(
							"SELECT 1 FROM managed_replication_jobs WHERE status IN ('running','uncertain') LIMIT 1"
						)
						.get()
				)
					return null;
				const result = this.sqlite
					.prepare(
						`UPDATE managed_replication_jobs SET status='running',owner_token=?,attempts=attempts+1,updated_at=? WHERE id=? AND status='pending' AND ${NOT_PAUSED}`
					)
					.run(ownerToken, Date.now(), id);
				return result.changes ? this.getById(id) : null;
			})
			.immediate();
	}
	private owns(fingerprint: string, ownerToken: string) {
		return !!this.sqlite
			.prepare(
				"SELECT 1 FROM managed_replication_jobs WHERE destination_fingerprint=? AND owner_token=? AND status='running'"
			)
			.get(fingerprint, ownerToken);
	}
	beginInitialization(fingerprint: string, ownerToken: string): boolean {
		return this.sqlite
			.transaction(
				() =>
					this.owns(fingerprint, ownerToken) &&
					!!this.sqlite
						.prepare(
							"UPDATE managed_replication_destinations SET init_state='initializing' WHERE fingerprint=? AND init_state='uninitialized'"
						)
						.run(fingerprint).changes
			)
			.immediate();
	}
	finalizeInitialization(fingerprint: string, ownerToken: string, repositoryId: string): boolean {
		if (!fullId(repositoryId)) return false;
		return this.sqlite
			.transaction(
				() =>
					this.owns(fingerprint, ownerToken) &&
					!!this.sqlite
						.prepare(
							"UPDATE managed_replication_destinations SET init_state='ready',actual_repository_id=? WHERE fingerprint=? AND init_state='initializing'"
						)
						.run(repositoryId, fingerprint).changes
			)
			.immediate();
	}
	finish(
		id: string,
		ownerToken: string,
		result: {
			status: 'completed' | 'failed' | 'uncertain' | 'cancelled';
			destinationSnapshotId?: string;
			failureCode?: string;
			lastErrorCode?: string;
		}
	): boolean {
		if (result.status === 'completed' && !fullId(result.destinationSnapshotId || ''))
			throw new AppError(409, 'Replica completion requires an exact verified snapshot.');
		const code = result.failureCode || result.lastErrorCode || null;
		if (code && !/^[a-z][a-z0-9-]{0,79}$/.test(code))
			throw new AppError(400, 'Invalid replication failure category.');
		return !!this.sqlite
			.prepare(
				`UPDATE managed_replication_jobs SET status=?,destination_snapshot_id=?,last_error_code=?,verified_at=?,updated_at=?,owner_token=CASE WHEN ?='uncertain' THEN owner_token ELSE NULL END WHERE id=? AND owner_token=? AND status='running'`
			)
			.run(
				result.status,
				result.destinationSnapshotId || null,
				code,
				result.status === 'completed' ? Date.now() : null,
				Date.now(),
				result.status,
				id,
				ownerToken
			).changes;
	}
	/**
	 * Ends the owner's turn and queues the same job again. Only for a job whose copy was stopped at
	 * the turn limit and whose processes are known to have stopped; the attempt count is kept.
	 */
	requeue(id: string, ownerToken: string): boolean {
		return !!this.sqlite
			.prepare(
				"UPDATE managed_replication_jobs SET status='pending',owner_token=NULL,last_error_code=NULL,updated_at=? WHERE id=? AND owner_token=? AND status='running'"
			)
			.run(Date.now(), id, ownerToken).changes;
	}
	retry(id: string): boolean {
		const job = this.getById(id);
		if (
			job?.status === 'uncertain' ||
			['initializing', 'uncertain', 'detached'].includes(
				this.getDestination(job?.destinationFingerprint || '')?.initState || ''
			)
		)
			throw new AppError(
				409,
				'Uncertain execution requires operator verification; automatic replay is refused.'
			);
		return !!this.sqlite
			.prepare(
				"UPDATE managed_replication_jobs SET status='pending',last_error_code=NULL,updated_at=? WHERE id=? AND status IN ('failed','cancelled')"
			)
			.run(Date.now(), id).changes;
	}
	cancelPending(id: string): boolean {
		return !!this.sqlite
			.prepare(
				"UPDATE managed_replication_jobs SET status='cancelled',last_error_code='cancelled',updated_at=? WHERE id=? AND status='pending'"
			)
			.run(Date.now(), id).changes;
	}
	/** No age/PID guess can prove a disconnected executor stopped. Retain the global slot. */
	markInterrupted(): number {
		return this.sqlite
			.prepare(
				"UPDATE managed_replication_jobs SET status='uncertain',last_error_code='execution-interrupted',updated_at=? WHERE status='running'"
			)
			.run(Date.now()).changes;
	}
	/** Small metadata-only batches; no hydration of historical SQL manifests. */
	completedBackupCandidates(limit = 10, afterId = ''): string[] {
		return this.sqlite
			.prepare(
				`SELECT b.id FROM backups b JOIN plans p ON p.id=b.plan_id WHERE b.id>? AND b.source_type='device' AND b.source_id!='main' AND b.status='completed' AND b.success=1 AND coalesce(b.in_progress,0)=0 AND json_valid(p.settings) AND json_extract(p.settings,'$.replication.enabled')=1 AND (SELECT count(*) FROM managed_replication_jobs j WHERE j.backup_id=b.id)<json_array_length(p.settings,'$.replication.storages')
		AND NOT EXISTS(SELECT 1 FROM json_each(CASE WHEN json_valid(b.mirrors) THEN b.mirrors ELSE '[]' END) m WHERE json_extract(m.value,'$.status')='failed' AND NOT EXISTS(SELECT 1 FROM managed_replication_jobs j WHERE j.backup_id=b.id AND j.replication_id=json_extract(m.value,'$.replicationId')))
		ORDER BY b.id LIMIT ?`
			)
			.all(afterId, Math.max(1, Math.min(25, limit)))
			.map(row => (row as { id: string }).id);
	}
	detach(planId: string, replicationId?: string): void {
		this.sqlite
			.transaction(() => {
				this.assertPlanIdle(planId);
				const condition = replicationId ? 'plan_id=? AND replication_id=?' : 'plan_id=?';
				this.sqlite
					.prepare(
						`UPDATE managed_replication_destinations SET init_state='detached' WHERE ${condition}`
					)
					.run(...(replicationId ? [planId, replicationId] : [planId]));
			})
			.immediate();
	}
}
