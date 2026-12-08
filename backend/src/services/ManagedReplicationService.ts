import { replicaSourceBinding } from '../utils/replicaSourceBinding';
import crypto from 'crypto';
import Cryptr from 'cryptr';
import type { Plan, NewPlan } from '../db/schema/plans';
import type { Storage } from '../db/schema/storages';
import { BackupStore } from '../stores/BackupStore';
import { PlanStore } from '../stores/PlanStore';
import { AgentStore } from '../stores/AgentStore';
import { StorageStore } from '../stores/StorageStore';
import { RemoteManagedRepositoryStore } from '../stores/RemoteManagedRepositoryStore';
import {
	ManagedReplicationStore,
	type ManagedReplicationJob,
	type ManagedReplicationPlanQueue,
} from '../stores/ManagedReplicationStore';
import { configService } from './ConfigService';
import { AppError } from '../utils/AppError';
import {
	canonicalS3RepositoryIdentity,
	storageRcloneOptions,
	trustEnvironment,
	isHcpMode,
} from '../utils/storageSecurity';
import {
	ManagedReplicationExecutor,
	ManagedReplicationError,
	type ManagedReplicationExecutorContract,
	type ReplicationSource,
} from '../utils/restic/ManagedReplicationExecutor';
import { REPLICATION_PROGRESS } from '../utils/restic/replicationProgress';
import { fullSnapshotId } from '../utils/restic/ManagedSftpRepositorySession';
import { lifecycleDatabases, parseRemoteLifecycle } from '../utils/remoteLifecycle';
import {
	replicaRepositoryIdentity,
	replicaRepositoryScope,
	replicaStorageKind,
	requiredReplicaKind,
	type ReplicaRepositoryIdentity,
} from '../utils/managedReplicaIdentity';
import { serverLogger } from '../utils/logger';
import type { BackupMirror, BackupMirrorFailover } from '../types/backups';

/** The class name of an unexpected error, never its message. */
const errorType = (error: unknown) => {
	const name = error instanceof Error ? error.constructor.name : typeof error;
	return /^[A-Za-z]{1,40}$/.test(name) ? name : 'unknown';
};

export interface ManagedReplicationCompletionHook {
	validatePlan(plan: Plan | NewPlan): Promise<void>;
	enqueueBackup(backupId: string): Promise<void>;
}

/** Open failovers (docs/BACKUP_FAILOVER.md) that replication must respect. */
export interface ManagedFailoverGuard {
	/** A failover backup whose snapshot is not in the primary yet has no source to copy from. */
	awaitingCopyBack(backupId: string): boolean;
	/** Replicas that still hold a failover snapshot waiting to be copied back. */
	openReplicas(planId: string): { replicationId: string; storageId: string; storagePath: string }[];
	/** Copy-back holds the replication slot while it runs. */
	executing(): boolean;
	/** The failover state shown on the replica mirror of a failover backup. */
	describe(backupId: string): (BackupMirrorFailover & { replicationId: string }) | undefined;
}

/**
 * Server-side replication. Replica credentials reach an Agent only inside the sealed field of a
 * failover backup command (docs/BACKUP_FAILOVER.md); replication itself never sends them.
 */
export class ManagedReplicationService implements ManagedReplicationCompletionHook {
	private readonly active = new Map<string, AbortController>();
	/** Plan of each running job, so a pause can stop only that plan's copy. */
	private readonly activePlans = new Map<string, string>();
	/** When each plan last gave up the slot (turn end or pause); see `runnable`. In memory only. */
	private readonly lastTurn = new Map<string, number>();
	private failoverGuard?: ManagedFailoverGuard;
	private ticking?: Promise<void>;
	private stopping = false;
	private readonly admissions = new Map<
		string,
		{ controller: AbortController; done: Promise<void> }
	>();
	constructor(
		private readonly jobs: ManagedReplicationStore,
		private readonly backups: BackupStore,
		private readonly plans: PlanStore,
		private readonly repositories: RemoteManagedRepositoryStore,
		private readonly agents: AgentStore,
		private readonly storages: StorageStore,
		private readonly remoteBackups: {
			getSftpRecoveryOptions(storageId: string): Promise<Record<string, string>>;
			/** SFTP or S3 (`type: 's3'`) read access of a plan's primary repository. */
			getRepositoryAccessOptions?(storageId: string): Promise<Record<string, string>>;
		},
		private readonly executor: ManagedReplicationExecutorContract = new ManagedReplicationExecutor(),
		private readonly secret = configService.config.SECRET
	) {}

	async validatePlan(plan: Plan | NewPlan): Promise<void> {
		const replication = plan.settings.replication;
		if (!replication) return;
		if (
			(replication.recoveryPolicy === 'assisted' || replication.recoveryPolicy === 'automatic') &&
			(plan.sourceType !== 'device' || plan.sourceId === 'main' || plan.method !== 'backup')
		)
			throw new AppError(
				400,
				`${replication.recoveryPolicy === 'automatic' ? 'Automatic' : 'Assisted'} Failover requires a managed remote filesystem backup.`
			);
		if (
			replication.backupFailover === 'automatic' &&
			(plan.sourceType !== 'device' || plan.sourceId === 'main' || plan.method !== 'backup')
		)
			throw new AppError(400, 'Backup failover requires a managed remote filesystem backup.');
		if (replication.backupFailover === 'automatic' && !replication.enabled)
			throw new AppError(400, 'Backup failover requires enabled replicas.');
		// A pending copy-back still reads its replica (docs/BACKUP_FAILOVER.md).
		const pinned = plan.id ? this.failoverGuard?.openReplicas(plan.id) || [] : [];
		if (
			pinned.some(
				open =>
					!replication.enabled ||
					!replication.storages?.some(
						item =>
							item.replicationId === open.replicationId &&
							item.storageId === open.storageId &&
							item.storagePath === open.storagePath
					)
			)
		)
			throw new AppError(
				409,
				'A failover backup still waits to be copied back from this replica. Keep the replica until the copy-back completes.'
			);
		if (!Array.isArray(replication.storages) || replication.storages.length > 2)
			throw new AppError(400, 'Managed Agent plans support at most two replica destinations.');
		if (!replication.enabled) return;
		if (replication.storages.length < 1)
			throw new AppError(400, 'Select one or two replica destinations.');
		if (replication.concurrent === true)
			throw new AppError(
				400,
				'Managed Agent replicas run sequentially within the shared resource limit.'
			);
		// An SFTP primary replicates to S3, an S3 primary to SFTP (S3_PRIMARY_REPLICATION.md 2).
		const primary = plan.storageId ? await this.storages.getById(plan.storageId) : null;
		const required = requiredReplicaKind(primary?.type);
		if (!required)
			throw new AppError(400, 'Managed Agent replication requires an SFTP or S3 primary.');
		const identities: ReplicaRepositoryIdentity[] = [];
		const ids = new Set<string>();
		for (const replica of replication.storages) {
			if (
				!/^[A-Za-z0-9_-]+$/.test(replica.replicationId) ||
				ids.has(replica.replicationId) ||
				replica.storageId === plan.storageId
			)
				throw new AppError(400, 'Replica identities and primary storage must be distinct.');
			ids.add(replica.replicationId);
			const storage = await this.storages.getById(replica.storageId);
			if (!storage || replicaStorageKind(storage.type) !== required)
				throw new AppError(
					400,
					required === 's3'
						? 'Managed Agent replication requires an HTTPS S3-compatible destination.'
						: 'An S3 primary replicates to an SFTP destination.'
				);
			await this.destinationAccess(storage); // decrypt/allowlist validation stays server side
			const identity = replicaRepositoryIdentity(storage, replica.storagePath);
			if (identities.some(other => this.overlaps(identity, other)))
				throw new AppError(409, 'Replica repository prefixes overlap.');
			identities.push(identity);
		}
		// Compare actual endpoint/bucket or host/account identities, not merely storage record IDs.
		for (const other of (await this.plans.getAll(false)) || []) {
			if (other.id === plan.id) continue;
			const references = [
				{ storageId: other.storageId, storagePath: other.storagePath },
				...(other.settings.replication?.storages || []),
			];
			for (const reference of references) {
				if (!reference.storageId || !reference.storagePath) continue;
				const storage = await this.storages.getById(reference.storageId);
				if (!storage || replicaStorageKind(storage.type) !== required) continue;
				let existing: { authority: string; prefix: string };
				try {
					existing =
						required === 's3'
							? canonicalS3RepositoryIdentity(storage, reference.storagePath)
							: replicaRepositoryScope(storage, reference.storagePath);
				} catch (error) {
					// An SFTP primary path that the server cannot normalize cannot be compared.
					if (required === 's3') throw error;
					throw new AppError(
						409,
						'Another plan uses an SFTP location that cannot be verified, so the replica folder cannot be checked for overlap.'
					);
				}
				if (identities.some(identity => this.overlaps(identity, existing)))
					throw new AppError(409, 'Replica repository overlaps another plan.');
			}
		}
	}

	setFailoverGuard(guard: ManagedFailoverGuard): void {
		this.failoverGuard = guard;
	}

	/** Rebuilds the mirror projection of one backup from the durable rows. */
	async refreshMirrors(backupId: string): Promise<void> {
		await this.project(backupId);
	}

	/** True while a replication copy runs; copy-back waits for the shared slot. */
	executing(): boolean {
		return this.active.size > 0;
	}

	/** Read and write access to a repository on S3 or SFTP storage, as used for replicas. */
	async repositoryAccess(
		storage: Storage
	): Promise<{ options: Record<string, string>; environment?: Record<string, string> }> {
		return this.destinationAccess(storage);
	}

	/** A startup rescan closes the completion-to-enqueue crash window. */
	async rescanCompleted(): Promise<void> {
		for (const id of this.jobs.completedBackupCandidates(10)) await this.enqueueBackup(id);
	}

	enqueueBackup(backupId: string): Promise<void> {
		if (this.stopping) return Promise.resolve();
		const existing = this.admissions.get(backupId);
		if (existing) return existing.done;
		const controller = new AbortController();
		// Admission reads the source SQL artifacts; stuck reads stop through the command watchdog.
		const timer = setTimeout(() => controller.abort('timeout'), REPLICATION_PROGRESS.limitMs);
		timer.unref();
		const done = this.admitBackup(backupId, controller.signal).finally(() => {
			clearTimeout(timer);
			this.admissions.delete(backupId);
		});
		this.admissions.set(backupId, { controller, done });
		return done;
	}

	private async admitBackup(backupId: string, signal: AbortSignal): Promise<void> {
		const backup = await this.backups.getById(backupId);
		if (!backup?.planId) return;
		const plan = await this.plans.getById(backup.planId);
		if (!plan?.settings.replication?.enabled) return;
		// Its snapshot is only in the replica until copy-back; copy-back enqueues it again.
		if (this.failoverGuard?.awaitingCopyBack(backupId)) return;
		try {
			await this.validatePlan(plan);
			const context = await this.source(backupId);
			const existing = await this.jobs.listByBackup(backupId);
			const missing = plan.settings.replication.storages.filter(
				replica => !existing.some(job => job.replicationId === replica.replicationId)
			);
			if (!missing.length) {
				await this.project(backupId);
				return;
			}
			const proof = await this.executor.inspectSource(context.source, signal);
			if (signal.aborted) throw new ManagedReplicationError('cancelled');
			for (const replica of missing) {
				const storage = await this.storages.getById(replica.storageId);
				if (!storage) throw new ManagedReplicationError('destination-unavailable');
				const identity = replicaRepositoryIdentity(storage, replica.storagePath);
				await this.jobs.reserveDestination({
					destinationFingerprint: identity.fingerprint,
					planId: plan.id,
					replicationId: replica.replicationId,
					sourceRepositoryId: context.repository.id,
					destinationStorageId: storage.id,
					destinationStoragePath: replica.storagePath,
					destinationAuthority: identity.authority,
					destinationPrefix: identity.prefix,
				});
				await this.jobs.enqueue({
					id: `managed-replication-${crypto.createHash('sha256').update(`${backupId}\0${replica.replicationId}`).digest('hex')}`,
					backupId,
					planId: plan.id,
					repositoryId: context.repository.id,
					agentId: context.repository.agentId,
					sourceStorageId: context.repository.storageId,
					sourceStoragePath: context.repository.storagePath,
					sourceSnapshotId: context.source.snapshotId,
					sourceRepositoryConfigId: proof.repositoryConfigId,
					sourceTreeId: proof.snapshot.tree,
					sourceBindingHash: context.bindingHash,
					replicationId: replica.replicationId,
					destinationStorageId: storage.id,
					destinationStoragePath: replica.storagePath,
					destinationFingerprint: identity.fingerprint,
					createdAt: Date.now(),
				});
			}
			await this.project(backupId);
		} catch (error) {
			const code = this.code(error);
			const durable = await this.jobs.listByBackup(backupId);
			if (durable.length) await this.project(backupId, code);
			else
				await this.backups.update(backupId, {
					mirrors: plan.settings.replication.storages.map(replica => ({
						...replica,
						status: 'failed' as const,
						error: `Replication admission failed (${code}).`,
						lastErrorCode: code,
					})),
				});
		}
	}

	/** Durable claims serialize processes; running/uncertain claims never expire. */
	tick(): Promise<void> {
		if (this.stopping) return Promise.resolve();
		if (this.ticking) return this.ticking;
		this.ticking = this.runTick().finally(() => {
			this.ticking = undefined;
		});
		return this.ticking;
	}

	private async runTick(): Promise<void> {
		// One heavy copy at a time: a failover copy-back holds the slot while it runs.
		if (this.failoverGuard?.executing()) return;
		for (const pending of await this.runnable()) {
			if (this.stopping) break;
			const token = crypto.randomBytes(32).toString('hex');
			const job = await this.jobs.claim(pending.id, token);
			if (!job) continue;
			const startedAt = Date.now();
			const controller = new AbortController();
			// A first copy of a large plan runs for days. A stuck command stops through the progress
			// watchdog (`stalled`); this only ends the turn of a job that keeps moving, since there is
			// one slot. Such a job is queued again below and continues where Restic's index left off.
			const timer = setTimeout(() => controller.abort('timeout'), REPLICATION_PROGRESS.limitMs);
			timer.unref();
			this.active.set(job.id, controller);
			this.activePlans.set(job.id, job.planId);
			await this.project(job.backupId);
			try {
				const context = await this.source(job.backupId);
				if (
					context.bindingHash !== job.sourceBindingHash ||
					context.repository.id !== job.repositoryId ||
					context.repository.agentId !== job.agentId ||
					context.repository.storageId !== job.sourceStorageId ||
					context.repository.storagePath !== job.sourceStoragePath ||
					context.source.snapshotId !== job.sourceSnapshotId
				)
					throw new ManagedReplicationError('source-binding-changed');
				const replica = context.plan.settings.replication?.storages.find(
					item => item.replicationId === job.replicationId
				);
				if (
					!context.plan.settings.replication?.enabled ||
					!replica ||
					replica.storageId !== job.destinationStorageId ||
					replica.storagePath !== job.destinationStoragePath
				)
					throw new ManagedReplicationError('destination-binding-changed');
				const storage = await this.storages.getById(job.destinationStorageId);
				if (
					!storage ||
					replicaRepositoryIdentity(storage, job.destinationStoragePath).fingerprint !==
						job.destinationFingerprint
				)
					throw new ManagedReplicationError('destination-binding-changed');
				const destination = await this.jobs.getDestination(job.destinationFingerprint);
				if (!destination || destination.initState === 'detached')
					throw new ManagedReplicationError('destination-unowned');
				const proof = await this.executor.inspectSource(context.source, controller.signal);
				if (
					proof.repositoryConfigId !== job.sourceRepositoryConfigId ||
					proof.snapshot.tree !== job.sourceTreeId
				)
					throw new ManagedReplicationError('source-binding-changed');
				const copied = await this.executor.copy({
					source: context.source,
					proof,
					signal: controller.signal,
					destination: {
						...(await this.destinationAccess(storage)),
						repositoryPath: job.destinationStoragePath,
					},
					state: {
						repositoryConfigId: destination.actualRepositoryId,
						initialization: destination.initState,
					},
					beginInitialization: async () => {
						if (!(await this.jobs.beginInitialization(job.destinationFingerprint, token)))
							throw new ManagedReplicationError('claim-lost');
					},
					bindRepository: async id => {
						if (!(await this.jobs.finalizeInitialization(job.destinationFingerprint, token, id)))
							throw new ManagedReplicationError('claim-lost');
						// A pause during initialization was not applied (see pausePlan). The destination
						// is ready now, so stop before the long copy starts.
						if (!controller.signal.aborted && this.jobs.pausedAt(job.planId) !== null)
							controller.abort('paused');
					},
				});
				await this.jobs.finish(job.id, token, {
					status: 'completed',
					destinationSnapshotId: copied.snapshotId,
				});
				serverLogger?.info(
					{
						event: 'managed_replication_job_completed',
						...this.jobLogFields(job),
						durationMs: Date.now() - startedAt,
					},
					'Managed replication job completed'
				);
			} catch (error) {
				const failure = this.code(error);
				// A timeout cannot prove termination: retain the durable fence when the
				// executor cannot establish that every child has actually stopped.
				const code = ['claim-lost', 'execution-uncertain'].includes(failure)
					? failure
					: controller.signal.reason === 'timeout'
						? 'timeout'
						: failure;
				const destination = await this.jobs.getDestination(job.destinationFingerprint);
				// The turn ended, or the plan was paused, while the copy was still moving and every
				// child is known to have stopped: queue the same job again instead of failing it.
				const reason = controller.signal.reason;
				const paused = reason === 'paused';
				if (
					(paused || (reason === 'timeout' && job.attempts < REPLICATION_PROGRESS.turns)) &&
					!['claim-lost', 'execution-uncertain'].includes(failure) &&
					destination?.initState === 'ready' &&
					(await this.jobs.requeue(job.id, token))
				) {
					this.lastTurn.set(job.planId, Date.now());
					serverLogger?.info(
						{
							event: paused ? 'managed_replication_job_paused' : 'managed_replication_job_requeued',
							...this.jobLogFields(job),
							step:
								(error instanceof ManagedReplicationError ? error.detail?.step : undefined) ??
								'unrecorded',
							durationMs: Date.now() - startedAt,
						},
						paused
							? 'Managed replication job stopped because its plan was paused'
							: 'Managed replication job queued again after its turn'
					);
					// End this tick: the next one orders the queue again, so the plan that just gave up
					// the slot does not get it back through another of its own queued jobs.
					break;
				}
				await this.jobs.finish(job.id, token, {
					status:
						destination?.initState === 'initializing' ||
						['claim-lost', 'execution-uncertain'].includes(code)
							? 'uncertain'
							: controller.signal.aborted && code !== 'timeout'
								? 'cancelled'
								: 'failed',
					failureCode: code,
				});
				const detail = error instanceof ManagedReplicationError ? error.detail : undefined;
				serverLogger?.warn(
					{
						event: 'managed_replication_job_failed',
						...this.jobLogFields(job),
						code,
						step: detail?.step ?? 'unrecorded',
						...(detail && 'exitCode' in detail ? { exitCode: detail.exitCode } : {}),
						...(detail?.signal ? { signal: detail.signal } : {}),
						...(detail?.backend ? { backend: detail.backend } : {}),
						...(error instanceof ManagedReplicationError ? {} : { errorType: errorType(error) }),
						durationMs: Date.now() - startedAt,
					},
					'Managed replication job failed'
				);
			} finally {
				clearTimeout(timer);
				this.active.delete(job.id);
				this.activePlans.delete(job.id);
				await this.project(job.backupId);
			}
		}
	}

	/**
	 * Pending jobs, with the plans that gave up the slot most recently last. The store lists the
	 * oldest waiting job of every plan first, so a large first copy lets every other plan's waiting
	 * job run between its turns, however many backups of its own plan are queued. Within a plan
	 * the store's longest-waiting order holds.
	 */
	private async runnable(): Promise<ManagedReplicationJob[]> {
		const rows = await this.jobs.listRunnable();
		const turn = (job: ManagedReplicationJob) => this.lastTurn.get(job.planId) ?? 0;
		return [...rows].sort((a, b) => turn(a) - turn(b));
	}

	/**
	 * Pauses the plan's replication (docs/REPLICATION_PAUSE.md). Its pending jobs wait, and a copy
	 * of the plan that is running now stops and is queued again, keeping what Restic recorded. A
	 * copy whose destination is not ready yet is not interrupted during initialization; it stops
	 * as soon as the destination is bound (`bindRepository`), before the copy itself.
	 */
	async pausePlan(planId: string): Promise<{ pausedAt: number; stopping: boolean }> {
		const pausedAt = await this.jobs.pausePlan(planId);
		let stopping = false;
		for (const [jobId, controller] of this.active) {
			if (this.activePlans.get(jobId) !== planId || controller.signal.aborted) continue;
			const job = await this.jobs.getById(jobId);
			const destination = job && (await this.jobs.getDestination(job.destinationFingerprint));
			if (destination?.initState !== 'ready') continue;
			controller.abort('paused');
			stopping = true;
		}
		return { pausedAt, stopping };
	}

	/** Lets the plan's waiting jobs run again; the next tick picks them up. */
	async resumePlan(planId: string): Promise<boolean> {
		const resumed = await this.jobs.resumePlan(planId);
		if (resumed) void this.tick().catch(() => undefined);
		return resumed;
	}

	pausedAt(planId: string): number | null {
		return this.jobs.pausedAt(planId);
	}

	/**
	 * The replication queue per plan for the Activity panel (docs/ACTIVITY_REPLICATION_QUEUE.md).
	 * `position` is a waiting plan's place in line, in the order the next tick claims its jobs;
	 * a plan copying now, a paused plan and a plan with nothing pending have none.
	 */
	async queue(): Promise<(ManagedReplicationPlanQueue & { position: number | null })[]> {
		const plans = await this.jobs.queueByPlan();
		const copying = new Set(plans.filter(plan => plan.running).map(plan => plan.planId));
		const line = [...new Set((await this.runnable()).map(job => job.planId))].filter(
			planId => !copying.has(planId)
		);
		return plans.map(plan => {
			const place = line.indexOf(plan.planId);
			return { ...plan, position: place < 0 ? null : place + 1 };
		});
	}

	async retryFailed(backupId: string, replicationId?: string): Promise<void> {
		const rows = (await this.jobs.listByBackup(backupId)).filter(
			row => replicationId === undefined || row.replicationId === replicationId
		);
		const backup = await this.backups.getById(backupId);
		const plan = backup?.planId ? await this.plans.getById(backup.planId) : null;
		const missing =
			plan?.settings.replication?.storages.filter(
				replica =>
					(replicationId === undefined || replica.replicationId === replicationId) &&
					!rows.some(row => row.replicationId === replica.replicationId)
			) || [];
		if (rows.some(row => row.status === 'uncertain' || row.status === 'running'))
			throw new AppError(409, 'Uncertain or active replication cannot be replayed.');
		let retried = false;
		if (missing.length || !rows.length) {
			await this.enqueueBackup(backupId);
			retried = (await this.jobs.listByBackup(backupId)).some(
				row =>
					row.status === 'pending' &&
					(replicationId === undefined || row.replicationId === replicationId)
			);
			if (!rows.length && !retried)
				throw new AppError(
					409,
					'Replication admission remains refused. Check the source and destination bindings.'
				);
		}
		for (const row of rows)
			if (['failed', 'cancelled'].includes(row.status))
				retried = (await this.jobs.retry(row.id)) || retried;
		if (!retried) throw new AppError(409, 'Only failed or cancelled replication can be retried.');
		await this.project(backupId);
	}
	async recoverInterrupted(): Promise<void> {
		this.jobs.markInterrupted();
	}
	async shutdown(): Promise<void> {
		this.stopping = true;
		for (const admission of this.admissions.values()) admission.controller.abort();
		for (const controller of this.active.values()) controller.abort();
		await Promise.allSettled([
			...(this.ticking ? [this.ticking] : []),
			...[...this.admissions.values()].map(admission => admission.done),
		]);
	}
	async cancel(id: string): Promise<void> {
		const active = this.active.get(id);
		if (!active) throw new AppError(409, 'This executor does not own the running replication.');
		active.abort();
	}

	private async source(backupId: string) {
		const backup = await this.backups.getById(backupId);
		if (
			!backup?.planId ||
			backup.status !== 'completed' ||
			backup.inProgress ||
			backup.success !== true ||
			backup.method !== 'backup' ||
			backup.sourceId === 'main' ||
			backup.sourceType !== 'device'
		)
			throw new ManagedReplicationError('backup-not-completed');
		const plan = await this.plans.getById(backup.planId);
		const repository = await this.repositories.getByPlanId(backup.planId);
		const agent = repository ? await this.agents.getAgentById(repository.agentId) : null;
		if (
			!plan ||
			!repository?.initializedAt ||
			!agent ||
			agent.revokedAt ||
			agent.deviceId !== backup.sourceId ||
			plan.sourceId !== backup.sourceId ||
			plan.sourceType !== backup.sourceType ||
			plan.method !== 'backup' ||
			repository.planId !== plan.id ||
			plan.storageId !== repository.storageId ||
			backup.storageId !== repository.storageId ||
			plan.storagePath !== repository.storagePath ||
			backup.storagePath !== repository.storagePath ||
			backup.encryption !== true
		)
			throw new ManagedReplicationError('source-binding-mismatch');
		const snapshotId = backup.completionStats?.snapshot_id;
		if (!fullSnapshotId.safeParse(snapshotId).success)
			throw new ManagedReplicationError('snapshot-id-incomplete');
		const lifecycle = backup.completionStats?.lifecycle;
		const configured = plan.settings.remoteLifecycle
			? lifecycleDatabases(parseRemoteLifecycle(plan.settings.remoteLifecycle))
			: [];
		const artifacts = lifecycle?.databases || (lifecycle?.database ? [lifecycle.database] : []);
		if (
			configured.length !== artifacts.length ||
			configured.some(
				item =>
					!artifacts.some(
						artifact =>
							artifact.path === `/pluton/database/${item.dumpFilename}` &&
							artifact.bytes > 0 &&
							artifact.bytes <= item.maxDumpBytes
					)
			)
		)
			throw new ManagedReplicationError('artifact-binding-mismatch');
		if (
			lifecycle?.databases &&
			configured.some(
				item =>
					!lifecycle.databases!.some(
						artifact =>
							artifact.databaseId === item.databaseId &&
							artifact.engine === item.engine &&
							artifact.database === item.database
					)
			)
		)
			throw new ManagedReplicationError('artifact-binding-mismatch');
		let password: string;
		try {
			password = new Cryptr(this.secret).decrypt(repository.encryptedPassword);
		} catch {
			throw new ManagedReplicationError('credentials-unavailable');
		}
		// The same server read path as Browse/Restore: SFTP options, or S3 options keyed by type.
		const options = this.remoteBackups.getRepositoryAccessOptions
			? await this.remoteBackups.getRepositoryAccessOptions(repository.storageId)
			: await this.remoteBackups.getSftpRecoveryOptions(repository.storageId);
		const source: ReplicationSource = {
			access: { options, repositoryPath: repository.storagePath, password },
			...(options.type === 's3' ? { environment: trustEnvironment() } : {}),
			planId: plan.id,
			backupId,
			snapshotId: snapshotId!,
			artifacts,
		};
		const bindingHash = replicaSourceBinding(backup);
		return { source, repository, plan, backup, bindingHash };
	}

	private async project(backupId: string, admissionFailureCode?: string) {
		const rows = await this.jobs.listByBackup(backupId);
		const backup = await this.backups.getById(backupId);
		const plan = backup?.planId ? await this.plans.getById(backup.planId) : null;
		const mirrors: BackupMirror[] = [];
		const failover = this.failoverGuard?.describe(backupId);
		const failoverFor = (replicationId: string) => {
			if (!failover || failover.replicationId !== replicationId) return {};
			const { replicationId: _replica, ...state } = failover;
			return { failover: state };
		};
		for (const row of rows) {
			const storage = await this.storages.getById(row.destinationStorageId);
			mirrors.push({
				replicationId: row.replicationId,
				storageId: row.destinationStorageId,
				storageName: storage?.name || 'Unavailable storage',
				storageType: storage?.type || 's3compatible',
				storagePath: row.destinationStoragePath,
				status:
					row.status === 'running'
						? 'started'
						: row.status === 'uncertain' || row.status === 'cancelled'
							? 'failed'
							: row.status,
				...(row.lastErrorCode
					? { error: `Replication needs attention (${row.lastErrorCode}).` }
					: {}),
				...this.details(row),
				...failoverFor(row.replicationId),
			});
		}
		for (const replica of plan?.settings.replication?.storages || []) {
			if (rows.some(row => row.replicationId === replica.replicationId)) continue;
			const previous = backup?.mirrors?.find(
				mirror =>
					mirror.replicationId === replica.replicationId &&
					mirror.storageId === replica.storageId &&
					mirror.storagePath === replica.storagePath
			);
			if (failover?.replicationId === replica.replicationId) {
				mirrors.push({
					...replica,
					status: ['backup-failed', 'failed'].includes(failover.status) ? 'failed' : 'pending',
					...failoverFor(replica.replicationId),
				});
				continue;
			}
			mirrors.push(
				admissionFailureCode
					? {
							...replica,
							status: 'failed',
							error: `Replication admission failed (${admissionFailureCode}).`,
							lastErrorCode: admissionFailureCode,
						}
					: previous || { ...replica, status: 'pending' }
			);
		}
		await this.backups.update(backupId, { mirrors });
	}
	/** Identifiers only: no storage names, paths, endpoints or credentials. */
	private jobLogFields(job: ManagedReplicationJob) {
		return {
			jobId: job.id,
			planId: job.planId,
			backupId: job.backupId,
			replicationId: job.replicationId,
			attempt: job.attempts,
		};
	}
	private details(row: ManagedReplicationJob) {
		return {
			sourceSnapshotId: row.sourceSnapshotId,
			snapshotId: row.destinationSnapshotId,
			attempts: row.attempts,
			lastErrorCode: row.lastErrorCode,
			verifiedAt: row.verifiedAt,
		};
	}
	/** Validated destination access; replica credentials stay on the server. */
	private async destinationAccess(
		storage: Storage
	): Promise<{ options: Record<string, string>; environment?: Record<string, string> }> {
		const kind = replicaStorageKind(storage.type);
		if (kind === 'sftp')
			return { options: await this.remoteBackups.getSftpRecoveryOptions(storage.id) };
		if (kind === 's3')
			return { options: this.destinationOptions(storage), environment: trustEnvironment() };
		throw new ManagedReplicationError('destination-configuration-invalid');
	}

	private destinationOptions(storage: Storage): Record<string, string> {
		const options = storageRcloneOptions(storage);
		const hostname = new URL(options.endpoint).hostname;
		const awsEndpoint = /^(?:s3|s3[.-][a-z0-9-]+)\.amazonaws\.com(?:\.cn)?$/.test(hostname);
		if ((storage.type === 's3compatible' || !awsEndpoint) && !isHcpMode(storage.settings))
			throw new AppError(
				400,
				'Enable protected HCP / pre-existing namespace mode before using this managed replica.'
			);
		return options;
	}
	private overlaps(
		a: { authority: string; prefix: string },
		b: { authority: string; prefix: string }
	) {
		return (
			a.authority === b.authority &&
			(a.prefix === b.prefix ||
				a.prefix.startsWith(`${b.prefix}/`) ||
				b.prefix.startsWith(`${a.prefix}/`))
		);
	}
	private code(error: unknown) {
		return error instanceof ManagedReplicationError
			? error.code
			: error instanceof AppError
				? `admission-${error.statusCode}`
				: 'execution-failed';
	}
}
