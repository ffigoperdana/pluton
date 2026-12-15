import crypto from 'crypto';
import {
	remoteBackupFailure,
	scheduledDispatchFailure,
	type ScheduledDispatchCode,
} from '../utils/remoteBackupDiagnostics';
import {
	supportsSourceDiagnostics,
	supportsVanishedSourceEntries,
	type SourceDiagnostics,
} from '../utils/sourceDiagnostics';
import Cryptr from 'cryptr';
import { parseBackupExclusions, sourceResticExclusions } from '../utils/backupExclusions';
import { Plan, NewPlan } from '../db/schema/plans';
import { type AgentCommand, type AgentIdentity } from '../db/schema/agents';
import { type Backup, type NewBackup } from '../db/schema/backups';
import { AgentStore } from '../stores/AgentStore';
import { BackupStore } from '../stores/BackupStore';
import { PlanStore } from '../stores/PlanStore';
import { RemoteManagedRepositoryStore } from '../stores/RemoteManagedRepositoryStore';
import { StorageStore } from '../stores/StorageStore';
import type { Storage } from '../db/schema/storages';
import {
	canonicalS3RepositoryIdentity,
	decryptStorageCredentials,
	isS3Storage,
	s3RepositoryScope,
} from '../utils/storageSecurity';
import {
	AGENT_S3_OVERLAP_MESSAGE,
	AGENT_S3_SCOPE_UNVERIFIED_MESSAGE,
	AGENT_S3_UNSUPPORTED_MESSAGE,
	assertAgentS3RepositoryPath,
	AgentS3OptionError,
	agentBackupPayloadVersion,
	agentS3RepositoryOptions,
	agentS3ScopesOverlap,
	agentSupportsS3Repository,
	isAgentS3StorageType,
	type AgentS3Secrets,
} from '../utils/agentS3Repository';
import {
	sealAgentCommandSecrets,
	type AgentCommandSealingContext,
	type AgentCommandSecrets,
} from '../utils/agentCommandSealing';
import { CronManager } from '../managers/CronManager';
import { BackupEventService } from './events/BackupEventService';
import { intervalToCron } from '../utils/intervalToCron';
import { scheduleTimeZone } from '../utils/planSchedule';
import { AppError, NotFoundError } from '../utils/AppError';
import { generateUID } from '../utils/helpers';
import type { PlanAddRunSettings, PlanSource } from '../types/plans';
import type { BackupCompletionStats } from '../types/backups';
import { projectRemoteProgress, type RemoteProgressEvent } from '../utils/remoteBackupProgress';
import { configService } from './ConfigService';
import {
	materializeRemoteLifecycle,
	materializeRemoteLifecycleCollection,
	parseRemoteLifecycle,
	lifecycleDatabases,
} from '../utils/remoteLifecycle';
import type { DatabaseArtifact, LifecycleWarning } from '../types/remoteLifecycle';
import { serverLogger } from '../utils/logger';
import type { ManagedReplicationCompletionHook } from './ManagedReplicationService';
import type { PreparedIndexHook } from './PreparedSnapshotIndexService';
import type { AgentSourceAccessService } from './AgentSourceAccessService';
import {
	RemoteCommandPreparationError,
	type RemoteCommandPreparationFailure,
	type RemoteCommandPreparationRuleCategory,
	type RemoteCommandPreparationStage,
} from './remoteCommandPreparation';

export { RemoteCommandPreparationError } from './remoteCommandPreparation';

const MINIMUM_AGENT_VERSION = [0, 2, 0] as const;
const MAX_SOURCE_PATH_LENGTH = 4_096;

/**
 * The first agent transport deliberately supports only the password-auth SFTP
 * settings already used by the standard storage form. Do not pass generic
 * rclone settings through this boundary: several SFTP options can execute an
 * external SSH binary or remote shell command, and agent-local file paths
 * would not be portable or safe to materialize.
 */
const SFTP_AGENT_OPTION_KEYS = new Set(['host', 'port', 'user', 'pass']);

type CommandReference = { backupId: string; planId: string; repositoryId: string };

/** A materialized primary repository. S3 keys stay apart from the plain options so that
 * payload version 5 can seal them (docs/S3_AGENT_REPOSITORY_DESIGN.md 10.2). */
type RepositoryTarget =
	| { type: 'sftp'; options: Record<string, string> }
	| { type: 's3'; options: Record<string, string>; secrets: AgentS3Secrets };

type PreparationStageDetails = {
	rejectedField?: string;
	ruleCategory?: RemoteCommandPreparationRuleCategory;
};

type SetPreparationStage = (
	stage: RemoteCommandPreparationStage,
	details?: PreparationStageDetails
) => void;

type RemoteCompletion = {
	success: boolean;
	cancelled?: boolean;
	error?: string;
	/** Closed, non-secret diagnostics sent by the Phase 4 agent. */
	failureStage?: string;
	failureCode?: string;
	sourceDiagnostics?: SourceDiagnostics;
	databaseId?: string;
	engine?: 'mysql' | 'mariadb' | 'postgresql';
	result?: {
		sourcePaths?: string[];
		snapshotId?: string;
		summary?: BackupCompletionStats;
		lifecycle?: {
			warnings: LifecycleWarning[];
			database?: { path: string; bytes: number; sha256: string };
			databases?: DatabaseArtifact[];
		};
		/** Agent 0.8.1: source entries that vanished between Restic's scan and read. */
		sourceWarnings?: { vanishedEntries: number };
	};
};

function versionAtLeast(value: string): boolean {
	const match = value.trim().match(/^v?(\d+)\.(\d+)\.(\d+)/);
	if (!match) return false;
	const actual = [Number(match[1]), Number(match[2]), Number(match[3])];
	for (let index = 0; index < MINIMUM_AGENT_VERSION.length; index += 1) {
		if (actual[index] > MINIMUM_AGENT_VERSION[index]) return true;
		if (actual[index] < MINIMUM_AGENT_VERSION[index]) return false;
	}
	return true;
}

function isNonEmptyString(value: unknown): value is string {
	return typeof value === 'string' && value.trim().length > 0;
}

function hasUnsafeControlCharacters(value: string): boolean {
	for (const character of value) {
		const code = character.charCodeAt(0);
		if (code <= 0x1f || code === 0x7f) return true;
	}
	return false;
}

function validateAbsoluteLinuxPath(value: string): void {
	if (
		!value ||
		value.length > MAX_SOURCE_PATH_LENGTH ||
		!value.startsWith('/') ||
		hasUnsafeControlCharacters(value) ||
		value.split(/[\\/]+/).includes('..')
	) {
		throw new AppError(400, 'Remote backup source must be one safe absolute Linux path.');
	}
}

function validateRepositoryPath(value: string): void {
	if (!value || value.length > MAX_SOURCE_PATH_LENGTH || hasUnsafeControlCharacters(value)) {
		throw new AppError(400, 'Remote backup destination path is invalid.');
	}
	if (value.split(/[\\/]+/).includes('..')) {
		throw new AppError(400, 'Remote backup destination path cannot contain traversal.');
	}
}

function commandReference(payload: Record<string, unknown>): CommandReference {
	const backupId = payload.backupId;
	const planId = payload.planId;
	const repositoryId = payload.repositoryId;
	if (
		!isNonEmptyString(backupId) ||
		!isNonEmptyString(planId) ||
		!isNonEmptyString(repositoryId) ||
		Object.keys(payload).some(key => !['backupId', 'planId', 'repositoryId'].includes(key))
	) {
		throw new AppError(400, 'Remote backup command payload is invalid.');
	}
	return { backupId, planId, repositoryId };
}

function hasEnabledScripts(plan: Pick<Plan | NewPlan, 'settings'>): boolean {
	return Object.values(plan.settings?.scripts || {}).some(
		items => Array.isArray(items) && items.length > 0
	);
}

function toFiniteNumber(value: unknown): number | undefined {
	return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function isMeaningfulStorageValue(value: unknown): boolean {
	if (typeof value === 'string') return value.trim().length > 0;
	if (typeof value === 'number') return Number.isFinite(value) && value !== 0;
	return value === true;
}

function isSafeSnapshotId(value: unknown): value is string {
	return typeof value === 'string' && /^[A-Fa-f0-9]{8,128}$/.test(value);
}

/** The plan's Agent cannot take a command now (docs/SCHEDULED_AGENT_OFFLINE.md). */
export class AgentUnavailableError extends AppError {
	constructor(readonly code: 'agent-offline' | 'agent-unavailable') {
		super(409, 'Remote agent is not available.');
		Object.setPrototypeOf(this, AgentUnavailableError.prototype);
	}
}

/** The plan already has a backup in progress: a scheduled tick is skipped, never failed. */
export class PlanBackupActiveError extends AppError {
	constructor() {
		super(409, 'A backup is already in progress for this plan.');
		Object.setPrototypeOf(this, PlanBackupActiveError.prototype);
	}
}

/** Stage 3 backup failover (docs/BACKUP_FAILOVER.md), seen from the backup command path. */
export interface BackupFailoverHook {
	/** The verified replica a queued failover backup writes to; undefined for a primary backup. */
	failoverTarget(backupId: string): Promise<{ storageId: string; storagePath: string } | undefined>;
	isFailoverBackup(backupId: string): boolean;
	afterFailure(backupId: string): Promise<void>;
	afterSuccess(backupId: string): Promise<void>;
}

/**
 * A narrow orchestration path for a managed remote filesystem backup. It is
 * intentionally not a replacement for RemoteStrategy: repair, unlock, prune,
 * Local script execution and generic commands remain unavailable. Phase 5 adds
 * only optional declarative database dumps and administrator-deployed hooks.
 */
export class RemoteBackupService {
	private readonly cronManager: CronManager<any>;
	private readonly eventService: BackupEventService;
	private replicationService?: ManagedReplicationCompletionHook;
	private failoverService?: BackupFailoverHook;
	private sourceAccessService?: AgentSourceAccessService;
	private preparedIndexHook?: PreparedIndexHook;
	/** Scheduled runs waiting one offline timeout for their Agent, by plan id. */
	private readonly scheduledRetries = new Map<string, ReturnType<typeof setTimeout>>();

	constructor(
		private readonly repositories: RemoteManagedRepositoryStore,
		private readonly agentStore: AgentStore,
		private readonly planStore: PlanStore,
		private readonly backupStore: BackupStore,
		private readonly storageStore: StorageStore,
		private readonly encryptionSecret = configService.config.SECRET
	) {
		this.cronManager = CronManager.getInstance<any>({
			'remote-backup': async (planId: string) => this.queueScheduledBackup(planId),
		});
		this.eventService = new BackupEventService(planStore, backupStore);
	}

	static isRemoteFilesystemPlan(plan: Pick<Plan | NewPlan, 'sourceId' | 'sourceType'>): boolean {
		return plan.sourceType === 'device' && plan.sourceId !== 'main';
	}

	setReplicationService(service: ManagedReplicationCompletionHook): void {
		this.replicationService = service;
	}

	setFailoverService(service: BackupFailoverHook): void {
		this.failoverService = service;
	}

	/** Background Browse index preparation after a completed primary backup. */
	setPreparedIndexHook(hook: PreparedIndexHook): void {
		this.preparedIndexHook = hook;
	}

	setSourceAccessService(service: AgentSourceAccessService): void {
		this.sourceAccessService = service;
	}

	/** Internal server recovery shares the same narrow SFTP allowlist/decryption. */
	async getSftpRecoveryOptions(storageId: string): Promise<Record<string, string>> {
		return (await this.materializeSftpStorage(storageId)).options;
	}

	/**
	 * Server read path of an Agent repository (browse, download, export, restore, recovery
	 * tests): SFTP options exactly as getSftpRecoveryOptions, S3 options keyed by `type: 's3'`
	 * for ManagedS3RecoverySession. Never consults the Agent, so snapshots already in S3 stay
	 * readable after an Agent rollback (S3_AGENT_REPOSITORY_DESIGN.md 6.7).
	 */
	async getRepositoryAccessOptions(storageId: string): Promise<Record<string, string>> {
		const target = await this.materializeRepositoryStorage(storageId);
		if (target.type === 'sftp') return target.options;
		return { type: 's3', ...target.options, ...target.secrets, env_auth: 'false' };
	}

	async validatePlanCreation(plan: NewPlan): Promise<void> {
		await this.assertSupportedPlan(plan);
	}

	async createManagedPlan(plan: Plan, runSettings?: PlanAddRunSettings): Promise<void> {
		await this.assertSupportedPlan(plan);
		const agent = await this.getCapableAgent(plan.sourceId);
		const existing = await this.repositories.getByPlanId(plan.id);
		if (existing) throw new AppError(409, 'Remote backup repository already exists for this plan.');
		const storagePath = plan.storagePath || '';
		validateRepositoryPath(storagePath);
		const password = crypto.randomBytes(32).toString('base64url');
		const encryptedPassword = new Cryptr(this.encryptionSecret).encrypt(password);
		await this.repositories.create({
			id: `remote-repo-${generateUID(20)}`,
			planId: plan.id,
			agentId: agent.agentId,
			storageId: plan.storageId as string,
			storagePath,
			encryptedPassword,
		});
		try {
			await this.ensureSchedule(plan);
			if (runSettings?.runNow ?? true) await this.queuePlanBackup(plan.id);
		} catch (error) {
			// Queue creation can fail after the scheduler has already persisted the
			// remote entry. Remove only this workflow's schedule; another scheduler
			// type may legitimately share the plan ID.
			await this.cronManager.removeSchedulesByType(plan.id, 'remote-backup');
			await this.repositories.deleteByPlanId(plan.id);
			throw error;
		}
	}

	async updateManagedPlan(plan: Plan): Promise<void> {
		await this.assertSupportedPlan(plan);
		const repository = await this.repositories.getByPlanId(plan.id);
		if (!repository) throw new NotFoundError('Managed remote repository was not found.');
		const agent = await this.getCapableAgent(plan.sourceId);
		if (repository.agentId !== agent.agentId) {
			throw new AppError(400, 'Changing a remote backup plan to another agent is not supported.');
		}
		await this.ensureSchedule(plan);
	}

	async removeManagedPlan(plan: Plan): Promise<{ storagePath: string }> {
		const repository = await this.repositories.getByPlanId(plan.id);
		if (!repository) throw new NotFoundError('Managed remote repository was not found.');
		const backups = ((await this.backupStore.getAll()) || []).filter(
			backup => backup.planId === plan.id && backup.inProgress
		);
		for (const backup of backups) {
			await this.agentStore.cancelCommand(`remote-backup-${backup.id}`);
			await this.eventService.onBackupCancelled({ planId: plan.id, backupId: backup.id });
		}
		await this.cronManager.removeSchedulesByType(plan.id, 'remote-backup');
		this.cancelScheduledRetries(plan.id);
		// PlanStore atomically escrows ciphertext and removes live repository/plan metadata.
		// Do not erase the only password before that transaction can commit.
		// This phase intentionally never deletes a remote Restic repository.
		return { storagePath: repository.storagePath };
	}

	async pausePlan(planId: string): Promise<boolean> {
		this.cancelScheduledRetries(planId);
		return this.cronManager.pauseSchedule(planId, 'remote-backup');
	}

	/**
	 * Drops pending offline-Agent waits of one plan, or of every plan (shutdown and tests):
	 * a pending wait must never fire after its plan was paused or removed.
	 */
	cancelScheduledRetries(planId?: string): void {
		for (const [id, timer] of this.scheduledRetries) {
			if (planId !== undefined && id !== planId) continue;
			clearTimeout(timer);
			this.scheduledRetries.delete(id);
		}
	}

	async resumePlan(planId: string): Promise<boolean> {
		const plan = await this.planStore.getById(planId);
		const agent = plan ? await this.agentStore.getAgentByDeviceId(plan.sourceId) : null;
		if (agent && this.sourceAccessService) {
			await this.sourceAccessService.assertModeChangeIdle(agent.agentId);
		} else if (agent?.capabilities.sourceAccessModesVersion === 1) {
			throw new AppError(409, 'Source Access mode validation is unavailable.');
		}
		return this.cronManager.resumeSchedule(planId, 'remote-backup');
	}

	/**
	 * Pausing a plan stops its schedule only, as for local plans: an explicit run
	 * (Backup Now, run on creation) of a paused plan is still queued. A Source
	 * Access mode setup keeps refusing every run through assertSupportedPlan.
	 */
	async queuePlanBackup(
		planId: string,
		options: { scheduled?: boolean } = {}
	): Promise<string> {
		const plan = await this.planStore.getById(planId);
		if (!plan) throw new NotFoundError('Plan not found.');
		// Before validation: a paused plan's tick is not a refused run (docs/SCHEDULED_AGENT_OFFLINE.md).
		if (options.scheduled && !plan.isActive) return 'Remote backup plan is paused.';
		// A busy Agent (live lease) gets the run queued behind its current command, like getCapableAgent.
		await this.assertSupportedPlan(plan, undefined, false, { queueBehindLiveLease: true });
		if (await this.planStore.hasActiveBackups(planId)) throw new PlanBackupActiveError();
		const repository = await this.repositories.getByPlanId(planId);
		if (!repository) throw new NotFoundError('Managed remote repository was not found.');
		const agent = await this.getCapableAgent(plan.sourceId);
		if (agent.agentId !== repository.agentId)
			throw new AppError(409, 'Remote agent identity changed.');

		const backupId = generateUID();
		const backup: NewBackup = {
			id: backupId,
			status: 'queued',
			inProgress: true,
			started: new Date(),
			planId,
			storageId: plan.storageId,
			storagePath: repository.storagePath,
			sourceId: plan.sourceId,
			sourceType: plan.sourceType,
			sourceConfig: plan.sourceConfig,
			method: 'backup',
			encryption: true,
			compression: Boolean(plan.settings.compression),
			taskStats: null,
		};
		await this.repositories.createBackupAndCommand({
			backup,
			command: {
				id: `remote-backup-${backupId}`,
				agentId: agent.agentId,
				idempotencyKey: `remote-backup:${backupId}`,
				// Credentials and the repository password are materialized only at poll time.
				payload: { backupId, planId, repositoryId: repository.id },
			},
		});
		return 'Remote filesystem backup queued.';
	}

	/**
	 * Queues the failover backup of a failed run (docs/BACKUP_FAILOVER.md). The row keeps the
	 * plan's primary binding like every backup of the plan; the command writes into the replica
	 * named by the failover record, which `record` inserts in the same transaction.
	 */
	async queueFailoverBackup(
		failed: Backup,
		agentId: string,
		repositoryId: string,
		replicaName: string,
		record: (backupId: string) => void
	): Promise<string> {
		const plan = failed.planId ? await this.planStore.getById(failed.planId) : null;
		if (!plan) throw new NotFoundError('Plan not found.');
		const backupId = generateUID();
		await this.repositories.createBackupAndCommand({
			backup: {
				id: backupId,
				title: 'Failover backup',
				description: `Failover of ${failed.id} to ${replicaName}.`,
				status: 'queued',
				inProgress: true,
				started: new Date(),
				planId: plan.id,
				storageId: plan.storageId,
				storagePath: failed.storagePath,
				sourceId: plan.sourceId,
				sourceType: plan.sourceType,
				sourceConfig: plan.sourceConfig,
				method: 'backup',
				encryption: true,
				compression: Boolean(plan.settings.compression),
				taskStats: null,
			},
			command: {
				id: `remote-backup-${backupId}`,
				agentId,
				idempotencyKey: `remote-backup:${backupId}`,
				payload: { backupId, planId: plan.id, repositoryId },
			},
			beforeCommit: () => record(backupId),
		});
		return backupId;
	}

	/**
	 * A failed run that recorded no snapshot leaves the server nothing to forget,
	 * so only its history row may go. Completed snapshots still need a future
	 * Agent forget capability. This never touches the repository: a partial
	 * snapshot Restic may have written before failing stays untracked, exactly as
	 * it already was while the row existed.
	 */
	async assertFailedHistoryRemovable(backup: Backup): Promise<void> {
		const recordedSnapshot = backup.completionStats?.snapshot_id;
		if (
			backup.status !== 'failed' ||
			backup.success === true ||
			backup.inProgress ||
			(typeof recordedSnapshot === 'string' && recordedSnapshot.trim() !== '') ||
			(backup.mirrors?.length ?? 0) > 0
		)
			throw new AppError(501, 'REMOTE_CAPABILITY_NOT_IMPLEMENTED');
		const command = await this.agentStore.getCommand(`remote-backup-${backup.id}`);
		if (command && ['queued', 'leased', 'acknowledged', 'running'].includes(command.state))
			throw new AppError(
				409,
				'Wait for the remote agent to finish this backup command before removing it.'
			);
	}

	async cancelBackup(
		planId: string,
		backupId: string
	): Promise<{ success: boolean; result: string }> {
		const backup = await this.backupStore.getById(backupId);
		const repository = await this.repositories.getByPlanId(planId);
		if (!backup || !repository || backup.planId !== planId || backup.sourceId === 'main') {
			throw new AppError(501, 'REMOTE_CAPABILITY_NOT_IMPLEMENTED');
		}
		if (!backup.inProgress) {
			throw new AppError(409, 'The remote backup is no longer in progress.');
		}
		await this.agentStore.cancelCommand(`remote-backup-${backupId}`);
		await this.eventService.onBackupCancelled({ planId, backupId });
		return { success: true, result: 'Remote backup cancellation requested.' };
	}

	async getBackupProgress(backupId: string) {
		const backup = await this.backupStore.getById(backupId);
		const repository = backup?.planId ? await this.repositories.getByPlanId(backup.planId) : null;
		if (!backup || !repository || backup.sourceId === 'main') {
			throw new AppError(501, 'REMOTE_CAPABILITY_NOT_IMPLEMENTED');
		}
		return projectRemoteProgress(backup);
	}

	/**
	 * Called during authenticated poll; returned data is never persisted in agent_commands.
	 * `sealing` carries the per-Agent secret and this lease's token; payload version 5 seals
	 * every secret with them (docs/S3_AGENT_REPOSITORY_DESIGN.md 10.3).
	 */
	async materializeCommand(
		agentId: string,
		command: AgentCommand,
		sealing?: AgentCommandSealingContext
	): Promise<Record<string, unknown>> {
		if (command.type !== 'BACKUP_FILESYSTEM') return command.payload;
		const failure: RemoteCommandPreparationFailure = { stage: 'command-ownership' };
		const setStage: SetPreparationStage = (
			stage: RemoteCommandPreparationStage,
			details?: PreparationStageDetails
		): void => {
			failure.stage = stage;
			delete failure.rejectedField;
			delete failure.ruleCategory;
			if (details?.rejectedField) failure.rejectedField = details.rejectedField;
			if (details?.ruleCategory) failure.ruleCategory = details.ruleCategory;
		};
		try {
			if (command.agentId !== agentId)
				throw new AppError(403, 'Command does not belong to this agent.');
			setStage('command-reference');
			const reference = commandReference(command.payload);
			failure.backupId = reference.backupId;
			failure.planId = reference.planId;
			setStage('managed-records');
			const [repository, plan, backup] = await Promise.all([
				this.repositories.getById(reference.repositoryId),
				this.planStore.getById(reference.planId),
				this.backupStore.getById(reference.backupId),
			]);
			if (
				!repository ||
				!plan ||
				!backup ||
				backup.planId !== plan.id ||
				repository.planId !== plan.id ||
				!backup.inProgress ||
				backup.status === 'cancelled' ||
				backup.sourceId !== plan.sourceId
			) {
				setStage('managed-plan-consistency');
				throw new AppError(409, 'Remote backup command no longer has a valid managed plan.');
			}
			failure.storageId = repository.storageId;
			if (repository.agentId !== agentId) {
				setStage('repository-agent');
				throw new AppError(403, 'Managed repository belongs to another agent.');
			}
			if (repository.storageId !== plan.storageId || repository.storagePath !== plan.storagePath) {
				setStage('repository-metadata');
				throw new AppError(409, 'Managed repository metadata no longer matches the plan.');
			}
			await this.assertSupportedPlan(plan, setStage, false);
			setStage('repository-path');
			// A failover backup writes into its verified replica (docs/BACKUP_FAILOVER.md).
			const failover = await this.failoverService?.failoverTarget(backup.id);
			const repositoryPath = failover ? failover.storagePath : repository.storagePath;
			validateRepositoryPath(repositoryPath);
			const target = await this.materializeRepositoryStorage(
				failover ? failover.storageId : repository.storageId,
				setStage
			);
			setStage('repository-secret-decryption');
			let repositoryPassword: string;
			try {
				repositoryPassword = new Cryptr(this.encryptionSecret).decrypt(
					repository.encryptedPassword
				);
			} catch {
				throw new AppError(500, 'Remote repository credentials could not be prepared.');
			}
			setStage('source-validation');
			const source = this.getSingleSource(plan.sourceConfig);
			const excludes = this.getSafeExcludes(plan.sourceConfig);
			// Retain an exact receipt of the policy actually executed. A queued
			// backup must not silently adopt exclusion edits made after queuing.
			if (
				(excludes.length || backup.sourceConfig?.excludes?.length) &&
				(!backup.sourceConfig ||
					JSON.stringify(backup.sourceConfig.includes) !==
						JSON.stringify(plan.sourceConfig.includes) ||
					JSON.stringify(this.getSafeExcludes(backup.sourceConfig)) !== JSON.stringify(excludes))
			) {
				throw new AppError(
					409,
					'Backup source or exclusions changed after queuing. Start a new backup.'
				);
			}
			const agent = await this.getCapableAgent(plan.sourceId);
			let lifecycle;
			if (plan.settings.remoteLifecycle) {
				setStage('database-credential-preparation');
				lifecycle =
					plan.settings.remoteLifecycle.version === 1
						? materializeRemoteLifecycle(
								plan.settings.remoteLifecycle,
								plan.settings.remoteLifecycle.database
									? await this.planStore.getDatabaseCredential(plan.id)
									: null,
								this.encryptionSecret
							)
						: materializeRemoteLifecycleCollection(
								plan.settings.remoteLifecycle,
								await this.planStore.getDatabaseCredentials(plan.id),
								this.encryptionSecret
							);
				const databases = lifecycleDatabases(lifecycle);
				if (
					(agent.capabilities as { backupLifecycleVersion?: number }).backupLifecycleVersion === 1
				) {
					const database = databases[0];
					const { databaseId: _id, ...legacyDatabase } = database || {};
					lifecycle = parseRemoteLifecycle({
						version: 1,
						...(database ? { database: legacyDatabase } : {}),
						preHook: lifecycle.preHook,
						postHook: lifecycle.postHook,
					});
				}
			}
			setStage('payload');
			// Shared by every version. sourceDiagnosticsVersion is sent exactly as today and is part
			// of version 5 (section 10.2); the payload carries no trust or CA setting (6.1 point 2).
			const common = {
				...(supportsSourceDiagnostics(agent.agentVersion) ? { sourceDiagnosticsVersion: 1 } : {}),
				...(supportsVanishedSourceEntries(agent.agentVersion)
					? { vanishedSourceEntriesVersion: 1 }
					: {}),
				...(lifecycle ? { lifecycle } : {}),
				backupId: backup.id,
				planId: plan.id,
				sourcePath: source,
				excludes,
				repository: {
					remoteName: 'pluton',
					path: repositoryPath,
					initialize: failover ? false : !repository.initializedAt,
				},
			};
			if (failover) {
				// Replica secrets travel sealed only; S3 needs an Agent that writes S3 repositories.
				setStage('repository-backend');
				if (agentBackupPayloadVersion(agent.capabilities) !== 5)
					throw new AppError(
						409,
						'Backup failover requires an Agent with sealed version 5 payloads.'
					);
				if (target.type === 's3') {
					if (!agentSupportsS3Repository(agent.capabilities))
						throw new AppError(409, AGENT_S3_UNSUPPORTED_MESSAGE);
					assertAgentS3RepositoryPath(repositoryPath);
				}
			}
			if (agentBackupPayloadVersion(agent.capabilities) !== 5) {
				// Versions 1 to 4 are unchanged and SFTP-only (section 10.2).
				if (target.type !== 'sftp') {
					setStage('repository-backend');
					throw new AppError(409, AGENT_S3_UNSUPPORTED_MESSAGE);
				}
				return {
					version: excludes.length ? 4 : lifecycle ? (lifecycle.version === 2 ? 3 : 2) : 1,
					...common,
					rclone: target,
					repositoryPassword,
				};
			}
			setStage('payload-sealing');
			if (!sealing) throw new AppError(500, 'Remote backup secrets could not be sealed.');
			let plainOptions: Record<string, string>;
			let secrets: AgentCommandSecrets;
			if (target.type === 's3') {
				plainOptions = target.options;
				secrets = {
					repositoryPassword,
					rclone: {
						access_key_id: target.secrets.access_key_id,
						secret_access_key: target.secrets.secret_access_key,
					},
				};
			} else {
				const { pass, ...sftpOptions } = target.options;
				plainOptions = sftpOptions;
				secrets = { repositoryPassword, rclone: { pass } };
			}
			// Section 10.3: database passwords travel only inside the sealed secrets.
			let sealedLifecycle: AgentCommandSecrets['lifecycle'];
			let plainLifecycle = lifecycle;
			if (lifecycle) {
				const required = (password: string | undefined): string => {
					if (!password) throw new AppError(500, 'Database backup credentials could not be prepared.');
					return password;
				};
				if (lifecycle.version === 2) {
					const passwords: Record<string, string> = {};
					const stripped = (lifecycle.databases || []).map(entry => {
						const { password, ...rest } = entry;
						if (!entry.databaseId) required(undefined);
						passwords[entry.databaseId as string] = required(password);
						return rest;
					});
					plainLifecycle = { ...lifecycle, databases: stripped };
					if (stripped.length) sealedLifecycle = { databases: passwords };
				} else if (lifecycle.database) {
					const { password, ...rest } = lifecycle.database;
					plainLifecycle = { ...lifecycle, database: rest };
					sealedLifecycle = { database: required(password) };
				}
			}
			if (sealedLifecycle) secrets = { ...secrets, lifecycle: sealedLifecycle };
			return {
				version: 5,
				...common,
				...(plainLifecycle ? { lifecycle: plainLifecycle } : {}),
				rclone: { type: target.type, options: plainOptions },
				sealed: sealAgentCommandSecrets(
					sealing.agentSecret,
					command.id,
					sealing.leaseToken,
					secrets
				),
			};
		} catch (error) {
			if (error instanceof RemoteCommandPreparationError) throw error;
			// AgentService logs only RemoteCommandPreparationError.safeMessage.
			// Preserve the established internal AppError text for callers that need it,
			// but never retain arbitrary provider/decryption exception text.
			throw new RemoteCommandPreparationError(
				failure,
				error instanceof AppError ? error.message : undefined
			);
		}
	}

	/**
	 * Restore to an Agent host (docs/AGENT_HOST_RESTORE.md 3.2): the plan's own managed
	 * repository, with the same plain/secret split and version 5 sealing as a backup.
	 * The repository password and storage secrets exist only inside `sealed`.
	 */
	async sealedRestoreRepository(input: {
		repositoryId: string;
		planId: string;
		agentId: string;
		capabilities: Record<string, unknown> | null | undefined;
		commandId: string;
		sealing: AgentCommandSealingContext;
	}): Promise<{
		repository: { remoteName: 'pluton'; path: string };
		rclone: { type: 'sftp' | 's3'; options: Record<string, string> };
		sealed: ReturnType<typeof sealAgentCommandSecrets>;
	}> {
		const repository = await this.repositories.getById(input.repositoryId);
		if (!repository || repository.planId !== input.planId)
			throw new AppError(409, 'The managed repository of this restore no longer exists.');
		if (repository.agentId !== input.agentId)
			throw new AppError(403, 'Managed repository belongs to another agent.');
		validateRepositoryPath(repository.storagePath);
		const target = await this.materializeRepositoryStorage(repository.storageId);
		if (target.type === 's3') {
			if (!agentSupportsS3Repository(input.capabilities))
				throw new AppError(409, AGENT_S3_UNSUPPORTED_MESSAGE);
			assertAgentS3RepositoryPath(repository.storagePath);
		}
		let repositoryPassword: string;
		try {
			repositoryPassword = new Cryptr(this.encryptionSecret).decrypt(repository.encryptedPassword);
		} catch {
			throw new AppError(500, 'Remote repository credentials could not be prepared.');
		}
		let plainOptions: Record<string, string>;
		let secrets: AgentCommandSecrets;
		if (target.type === 's3') {
			plainOptions = target.options;
			secrets = {
				repositoryPassword,
				rclone: {
					access_key_id: target.secrets.access_key_id,
					secret_access_key: target.secrets.secret_access_key,
				},
			};
		} else {
			const { pass, ...sftpOptions } = target.options;
			plainOptions = sftpOptions;
			secrets = { repositoryPassword, rclone: { pass } };
		}
		return {
			repository: { remoteName: 'pluton', path: repository.storagePath },
			rclone: { type: target.type, options: plainOptions },
			sealed: sealAgentCommandSecrets(
				input.sealing.agentSecret,
				input.commandId,
				input.sealing.leaseToken,
				secrets
			),
		};
	}

	async recordCommandEvent(
		command: AgentCommand,
		event: RemoteProgressEvent,
		sequence = command.lastEventSequence
	): Promise<void> {
		if (command.type !== 'BACKUP_FILESYSTEM') return;
		const reference = commandReference(command.payload);
		const updated = await this.backupStore.updateRemoteProgress(
			reference.backupId,
			reference.planId,
			command.id,
			command.attemptCount,
			sequence,
			event
		);
		if (!updated) return;
		if (event.lifecycleStage && serverLogger) {
			serverLogger.info(
				{
					agentEvent: 'backup_lifecycle_stage',
					planId: reference.planId,
					backupId: reference.backupId,
					lifecycleStage: event.lifecycleStage,
					...(event.databaseId
						? {
								databaseId: event.databaseId,
								engine: event.engine,
								ordinal: event.ordinal,
								count: event.count,
							}
						: {}),
				},
				'Remote backup lifecycle stage'
			);
		}
	}

	async completeCommand(command: AgentCommand, completion: RemoteCompletion): Promise<void> {
		if (command.type !== 'BACKUP_FILESYSTEM') return;
		const reference = commandReference(command.payload);
		const current = await this.backupStore.getById(reference.backupId);
		if (
			current &&
			['completed', 'failed', 'cancelled'].includes(current.status || '') &&
			!(current.status === 'cancelled' && completion.success && completion.result?.lifecycle)
		)
			return;
		if (
			(command.state === 'cancelled' || completion.cancelled) &&
			!(completion.success && completion.result?.lifecycle)
		) {
			await this.eventService.onBackupCancelled({
				planId: reference.planId,
				backupId: reference.backupId,
			});
			this.afterFailover(reference.backupId);
			return;
		}
		if (!completion.success) {
			await this.eventService.onBackupFailure({
				planId: reference.planId,
				backupId: reference.backupId,
				error: remoteBackupFailure(completion),
				...(completion.failureStage && completion.failureCode
					? {
							sourceFailure: {
								failureStage: completion.failureStage,
								failureCode: completion.failureCode,
								...(completion.sourceDiagnostics
									? { sourceDiagnostics: completion.sourceDiagnostics }
									: {}),
							},
						}
					: {}),
			});
			// Stage 3: a pre-upload outage of the primary may move this run to a replica.
			this.afterFailover(reference.backupId);
			return;
		}
		const summary = completion.result?.summary;
		const snapshotId = completion.result?.snapshotId;
		if (!summary || !isSafeSnapshotId(snapshotId) || summary.snapshot_id !== snapshotId) {
			await this.eventService.onBackupFailure({
				planId: reference.planId,
				backupId: reference.backupId,
				error: 'Remote agent completed without valid snapshot metadata.',
			});
			return;
		}
		const plan = await this.planStore.getById(reference.planId);
		const lifecycleReport = completion.result?.lifecycle;
		const configured = plan?.settings.remoteLifecycle
			? lifecycleDatabases(parseRemoteLifecycle(plan.settings.remoteLifecycle))
			: [];
		const reported = lifecycleReport?.databases;
		if (
			(lifecycleReport && !/^[a-f0-9]{64}$/.test(snapshotId)) ||
			(configured.length > 1 && !reported) ||
			(reported &&
				(reported.length !== configured.length ||
					configured.some(
						entry =>
							!reported.some(
								artifact =>
									artifact.databaseId === entry.databaseId &&
									artifact.engine === entry.engine &&
									artifact.database === entry.database &&
									artifact.path === `/pluton/database/${entry.dumpFilename}` &&
									artifact.bytes > 0 &&
									artifact.bytes <= entry.maxDumpBytes
							)
					)))
		) {
			await this.eventService.onBackupFailure({
				planId: reference.planId,
				backupId: reference.backupId,
				error:
					'Remote agent completed without valid database artifact metadata (snapshot-confirmation/snapshot-confirmation-failed).',
			});
			return;
		}
		await this.eventService.onBackupComplete({
			planId: reference.planId,
			backupId: reference.backupId,
			success: true,
			summary: {
				...summary,
				...(completion.result?.sourcePaths ? { sourcePaths: completion.result.sourcePaths } : {}),
				...(completion.result?.lifecycle ? { lifecycle: completion.result.lifecycle } : {}),
			},
		});
		const vanishedEntries = completion.result?.sourceWarnings?.vanishedEntries;
		const vanishedNote = vanishedEntries
			? `${vanishedEntries} source ${vanishedEntries === 1 ? 'entry' : 'entries'} vanished while the backup ran and ${vanishedEntries === 1 ? 'is' : 'are'} not in this snapshot.`
			: undefined;
		if (vanishedNote) {
			serverLogger?.warn(
				{
					agentEvent: 'backup_source_entries_vanished',
					planId: reference.planId,
					backupId: reference.backupId,
					vanishedEntries,
				},
				'Snapshot completed without source entries that vanished during the backup'
			);
			if (!completion.result?.lifecycle?.warnings.length)
				await this.backupStore.update(reference.backupId, {
					errorMsg: `Snapshot completed; ${vanishedNote}`,
				});
		}
		if (completion.result?.lifecycle?.warnings.length) {
			await this.backupStore.update(reference.backupId, {
				errorMsg:
					'Snapshot completed; lifecycle cleanup needs attention: ' +
					completion.result.lifecycle.warnings
						.map(warning => `${warning.stage}/${warning.code}`)
						.join(', ') +
					(vanishedNote ? `; ${vanishedNote}` : ''),
			});
			serverLogger?.warn(
				{
					agentEvent: 'backup_lifecycle_warning',
					planId: reference.planId,
					backupId: reference.backupId,
					warnings: completion.result.lifecycle.warnings,
				},
				'Snapshot completed with lifecycle warnings'
			);
		}
		const failoverBackup = this.failoverService?.isFailoverBackup(reference.backupId) === true;
		// A failover run wrote into the replica; the primary repository was not touched.
		if (!failoverBackup) await this.repositories.markInitialized(reference.repositoryId);
		if (plan) {
			const snapshotIds = new Set([...(plan.stats?.snapshots || []), snapshotId]);
			await this.planStore.update(plan.id, {
				stats: {
					size: Math.max(plan.stats?.size || 0, summary.total_bytes_processed || 0),
					snapshots: [...snapshotIds],
				},
				lastBackupTime: new Date(),
			});
		}
		if (failoverBackup) {
			// Verified in the replica, then copied back; replication follows the copy-back.
			void this.failoverService?.afterSuccess(reference.backupId).catch(() => {
				serverLogger?.warn(
					{ event: 'backup_failover_verification_interrupted', backupId: reference.backupId },
					'Failover verification needs reconciliation.'
				);
			});
			return;
		}
		if (plan?.settings.replication?.enabled) {
			// The primary result stays independent from replica admission/execution.
			// Startup reconciliation also scans completed rows if this process exits here.
			void this.replicationService?.enqueueBackup(reference.backupId).catch(() => {
				serverLogger?.warn(
					{ event: 'managed_replication_admission_interrupted', code: 'admission-interrupted' },
					'Replica admission needs reconciliation.'
				);
			});
		}
		// Queued only; the preparation waits until no backup or replication runs.
		try {
			this.preparedIndexHook?.enqueue(reference.backupId);
		} catch {
			/* Preparation is optional; it never affects the backup result. */
		}
	}

	private afterFailover(backupId: string): void {
		void this.failoverService?.afterFailure(backupId).catch(() => {
			serverLogger?.warn(
				{ event: 'backup_failover_decision_interrupted', backupId },
				'Backup failover decision needs reconciliation.'
			);
		});
	}

	async reconcileSchedules(): Promise<void> {
		const plans = (await this.planStore.getAll(false)) || [];
		const plansById = new Map(plans.map(plan => [plan.id, plan]));
		const schedules = await this.cronManager.getSchedules();
		for (const [planId, entries] of schedules) {
			if (!entries.some(entry => entry.type === 'remote-backup')) continue;
			const plan = plansById.get(planId);
			if (
				!plan ||
				!RemoteBackupService.isRemoteFilesystemPlan(plan) ||
				!(await this.repositories.getByPlanId(planId))
			) {
				await this.cronManager.removeSchedulesByType(planId, 'remote-backup');
			}
		}
		for (const plan of plans) {
			if (!RemoteBackupService.isRemoteFilesystemPlan(plan)) continue;
			if (!(await this.repositories.getByPlanId(plan.id))) continue;
			try {
				await this.ensureSchedule(plan);
			} catch {
				// Capability degradation is surfaced when the user runs the plan; startup must continue.
			}
		}
	}

	/**
	 * A scheduled run the server cannot dispatch is a failed run in the plan history
	 * (docs/SCHEDULED_AGENT_OFFLINE.md). An offline Agent gets one offline timeout to
	 * come back first, so a server or Agent restart at the scheduled minute is not a
	 * failure. A paused plan or a run already in progress is skipped, not failed.
	 */
	private async queueScheduledBackup(planId: string, retried = false): Promise<void> {
		try {
			await this.queuePlanBackup(planId, { scheduled: true });
		} catch (error) {
			const waitForAgent =
				!retried && error instanceof AgentUnavailableError && error.code === 'agent-offline';
			if (waitForAgent && !this.scheduledRetries.has(planId)) {
				const timer = setTimeout(() => {
					this.scheduledRetries.delete(planId);
					void this.queueScheduledBackup(planId, true);
				}, this.scheduledOfflineRetryMs());
				timer.unref?.();
				this.scheduledRetries.set(planId, timer);
			}
			const recordedBackupId = waitForAgent
				? undefined
				: await this.recordRefusedSchedule(planId, error).catch(() => null);
			serverLogger.warn(
				{
					schedulerEvent: waitForAgent
						? 'remote_backup_waiting_for_agent'
						: 'remote_backup_not_queued',
					planId,
					status: error instanceof AppError ? error.statusCode : 500,
					// Server-written AppError text only (for example "already in progress").
					...(error instanceof AppError ? { reason: error.message } : {}),
					...(recordedBackupId ? { failedBackupId: recordedBackupId } : {}),
					...(recordedBackupId === null ? { failedRunNotRecorded: true } : {}),
				},
				waitForAgent
					? 'Agent is offline at the scheduled time; retrying once after the offline timeout.'
					: 'Scheduled remote backup was not queued; inspect Agent status and plan history.'
			);
		}
	}

	private scheduledOfflineRetryMs(): number {
		return (configService.config.AGENT_OFFLINE_TIMEOUT_SECONDS || 90) * 1_000;
	}

	/**
	 * Writes the refused scheduled run as a failed backup. Consecutive refusals with the
	 * same reason update the newest row (count and Date) instead of adding one row and one
	 * notification per missed slot. Returns the row id, or undefined when nothing failed.
	 */
	private async recordRefusedSchedule(planId: string, error: unknown): Promise<string | undefined> {
		if (error instanceof PlanBackupActiveError) return undefined;
		const plan = await this.planStore.getById(planId);
		if (!plan || !plan.isActive || !RemoteBackupService.isRemoteFilesystemPlan(plan))
			return undefined;
		// A run that started meanwhile, or won the createBackupAndCommand race, is not a refusal.
		if (await this.planStore.hasActiveBackups(planId)) return undefined;
		const code: ScheduledDispatchCode =
			error instanceof AgentUnavailableError ? error.code : 'scheduled-run-refused';
		const errorMsg = scheduledDispatchFailure(
			code,
			code === 'scheduled-run-refused' && error instanceof AppError ? error.message : undefined
		);
		const missedRuns = (count: number) =>
			count === 1
				? 'The scheduled run did not start.'
				: `${count} consecutive scheduled runs did not start; the Date column shows the latest.`;
		const latest = await this.backupStore.latestPlanBackup(planId);
		const previous = latest?.progressStats?.missedScheduledRuns;
		if (
			latest &&
			latest.status === 'failed' &&
			!latest.inProgress &&
			latest.errorMsg === errorMsg &&
			latest.progressStats?.sourceFailure?.failureStage === 'scheduled-dispatch' &&
			typeof previous === 'number'
		) {
			await this.backupStore.update(latest.id, {
				ended: new Date(),
				description: missedRuns(previous + 1),
				progressStats: { ...latest.progressStats, missedScheduledRuns: previous + 1 },
			});
			return latest.id;
		}
		const repository = await this.repositories.getByPlanId(planId);
		const backupId = generateUID();
		const created = await this.backupStore.create({
			id: backupId,
			title: 'Scheduled backup not started',
			description: missedRuns(1),
			status: 'failed',
			inProgress: false,
			success: false,
			ended: new Date(),
			errorMsg,
			planId,
			storageId: plan.storageId,
			storagePath: repository?.storagePath || plan.storagePath,
			sourceId: plan.sourceId,
			sourceType: plan.sourceType,
			sourceConfig: plan.sourceConfig,
			method: 'backup',
			encryption: true,
			compression: Boolean(plan.settings.compression),
			taskStats: null,
			progressStats: {
				bytesProcessed: 0,
				filesProcessed: 0,
				total_files_processed: 0,
				total_bytes_processed: 0,
				sourceFailure: { failureStage: 'scheduled-dispatch', failureCode: code },
				missedScheduledRuns: 1,
			},
		});
		if (!created) return undefined;
		await this.eventService.onFailureRecorded({
			planId,
			backupId,
			error: errorMsg,
			started: created.started || new Date(),
		});
		return backupId;
	}

	private async ensureSchedule(plan: Plan): Promise<void> {
		const cronExpression = intervalToCron(plan.settings.interval);
		const options = {
			timeZone: scheduleTimeZone(plan.settings.interval.timeZone),
			isActive: plan.isActive,
			taskCallback: async (planId: string) => this.queueScheduledBackup(planId),
		};
		const existing = await this.cronManager.getSchedule(plan.id);
		if (existing?.some(entry => entry.type === 'remote-backup')) {
			await this.cronManager.updateSchedule(plan.id, cronExpression, options, 'remote-backup');
		} else {
			await this.cronManager.scheduleTask(plan.id, cronExpression, options, 'remote-backup');
		}
		await this.cronManager.activateLoadedSchedule(plan.id, 'remote-backup');
	}

	private async assertSupportedPlan(
		plan: Plan | NewPlan,
		setPreparationStage?: SetPreparationStage,
		validateReplicaConfiguration = true,
		sourceAccess: { queueBehindLiveLease?: boolean } = {}
	): Promise<void> {
		setPreparationStage?.('plan-shape');
		if (!RemoteBackupService.isRemoteFilesystemPlan(plan) || plan.method !== 'backup') {
			throw new AppError(400, 'Only remote filesystem incremental backup is available.');
		}
		if (plan.settings.encryption !== true) {
			throw new AppError(
				400,
				'Remote filesystem backups require their managed repository password.'
			);
		}
		if (hasEnabledScripts(plan)) {
			throw new AppError(400, 'Scripts are not available for remote filesystem backups.');
		}
		// The primary storage type decides the repository backend (S3_AGENT_REPOSITORY_DESIGN.md 6.1.1).
		setPreparationStage?.('storage-lookup');
		const storage = await this.storageStore.getById(plan.storageId as string);
		const s3Primary = Boolean(storage && isAgentS3StorageType(storage.type));
		// Stage 2: an S3 primary replicates to SFTP; validatePlan enforces the replica type.
		setPreparationStage?.('plan-shape');
		if (plan.settings.replication?.enabled) {
			if (!this.replicationService)
				throw new AppError(503, 'Managed replication executor is not configured.');
			// Existing primary backups remain available when a mirror loses access.
			// Creation/settings changes still validate destination credentials and scope.
			if (validateReplicaConfiguration) await this.replicationService.validatePlan(plan);
		}
		if ((plan.settings.replication?.storages?.length || 0) > 2) {
			throw new AppError(400, 'Managed Agent plans support at most two replica destinations.');
		}
		setPreparationStage?.('source-validation');
		const sourcePath = this.getSingleSource(plan.sourceConfig);
		this.getSafeExcludes(plan.sourceConfig);
		setPreparationStage?.('repository-path');
		validateRepositoryPath(plan.storagePath || '');
		setPreparationStage?.('agent-capability');
		const sourceAgent = await this.getCapableAgent(plan.sourceId);
		if (
			this.getSafeExcludes(plan.sourceConfig).length &&
			sourceAgent.capabilities.backupExclusionsVersion !== 1
		) {
			throw new AppError(
				409,
				'Update the Agent before using Backup Exclusions (capability v1 required).'
			);
		}
		await this.sourceAccessService?.assertModeChangeIdle(sourceAgent.agentId);
		if (sourceAgent.capabilities.sourceAccessVersion === 1) {
			setPreparationStage?.('source-validation');
			if (!this.sourceAccessService)
				throw new AppError(409, 'Source Access validation is unavailable.');
			await this.sourceAccessService.assertPlanSource(sourceAgent, sourcePath, sourceAccess);
		}
		if (plan.settings.remoteLifecycle !== undefined) {
			setPreparationStage?.('lifecycle-configuration');
			const lifecycle = parseRemoteLifecycle(plan.settings.remoteLifecycle);
			const databases = lifecycleDatabases(lifecycle);
			if (databases.some(db => db.password !== undefined))
				throw new AppError(400, 'Database password cannot be stored in plan settings.');
			const agent = await this.getCapableAgent(plan.sourceId);
			const capabilities = agent.capabilities as {
				backupLifecycleVersion?: number;
				databaseEngines?: string[];
				hooksConfigured?: boolean;
			};
			if (
				![1, 2].includes(capabilities.backupLifecycleVersion || 0) ||
				(capabilities.backupLifecycleVersion === 1 &&
					(databases.length > 1 || databases.some(db => db.engine === 'postgresql'))) ||
				databases.some(db => !capabilities.databaseEngines?.includes(db.engine)) ||
				((lifecycle.preHook || lifecycle.postHook) && capabilities.hooksConfigured !== true)
			) {
				throw new AppError(
					409,
					'Remote agent does not support the selected database lifecycle or hooks. Update the agent and install the required dump client/hooks first.'
				);
			}
		}
		if (s3Primary) {
			setPreparationStage?.('repository-backend');
			if (!agentSupportsS3Repository(sourceAgent.capabilities))
				throw new AppError(409, AGENT_S3_UNSUPPORTED_MESSAGE);
			await this.assertS3PrimaryEligible(plan, storage!, setPreparationStage);
			return;
		}
		setPreparationStage?.('sftp-storage-lookup');
		if (!storage || storage.type !== 'sftp') {
			throw new AppError(400, 'Remote filesystem backups require an SFTP or S3 destination.');
		}
	}

	private async getCapableAgent(deviceId: string): Promise<AgentIdentity> {
		const agent = await this.agentStore.getAgentByDeviceId(deviceId);
		const offlineTimeoutMs = (configService.config.AGENT_OFFLINE_TIMEOUT_SECONDS || 90) * 1_000;
		const heartbeatFresh =
			!!agent?.lastSeen && Date.now() - agent.lastSeen.getTime() <= offlineTimeoutMs;
		// An Agent busy with a long backup sends no heartbeat but renews its lease. The
		// new command then waits in the durable queue instead of being refused (and a
		// scheduled run silently skipped); the Agent runs it as soon as it is free.
		if (!agent || agent.revokedAt) throw new AgentUnavailableError('agent-unavailable');
		if (!heartbeatFresh && !(await this.agentStore.hasLiveCommand(agent.agentId)))
			throw new AgentUnavailableError('agent-offline');
		const capabilities = agent.capabilities as {
			filesystemRootsConfigured?: unknown;
			commandTypes?: unknown;
		};
		const commands = Array.isArray(capabilities.commandTypes) ? capabilities.commandTypes : [];
		if (
			capabilities.filesystemRootsConfigured !== true ||
			!commands.includes('BACKUP_FILESYSTEM') ||
			!isNonEmptyString(agent.resticVersion) ||
			!isNonEmptyString(agent.rcloneVersion) ||
			!versionAtLeast(agent.agentVersion)
		) {
			throw new AppError(409, 'Remote agent does not yet support filesystem backup.');
		}
		return agent;
	}

	/**
	 * docs/S3_AGENT_REPOSITORY_DESIGN.md 6.1.1: the replication-destination HCP rules, a
	 * prefix inside the bucket, and no overlap with another plan's primary or replica
	 * (disabled replicas still own their prefix). PlanStore re-checks registered replica
	 * destinations inside its write transaction; the Agent refuses a non-empty prefix.
	 */
	private async assertS3PrimaryEligible(
		plan: Plan | NewPlan,
		storage: Pick<Storage, 'id' | 'type' | 'credentials' | 'settings'>,
		setPreparationStage?: SetPreparationStage
	): Promise<void> {
		const credentials = decryptStorageCredentials(storage, this.encryptionSecret);
		try {
			agentS3RepositoryOptions(storage, credentials);
		} catch (error) {
			if (error instanceof AgentS3OptionError)
				setPreparationStage?.('s3-storage-validation', {
					rejectedField: error.field,
					ruleCategory: error.rule,
				});
			throw error;
		}
		const identity = canonicalS3RepositoryIdentity(storage, plan.storagePath || '', credentials);
		assertAgentS3RepositoryPath(plan.storagePath || '');
		// Repositories kept after a plan was deleted (or by a relocation) still own their prefix.
		const retained = ((await this.planStore.getStorageRemovalReferences()) || [])
			.filter(reference => reference.kind === 'retained' && reference.storageId)
			.map(reference => ({ storageId: reference.storageId, storagePath: reference.storagePath }));
		const owners: Array<{ id?: string; references: Array<{ storageId: string | null; storagePath?: string | null }> }> = [
			...((await this.planStore.getAll(false)) || []).map(other => ({
				id: other.id,
				references: [
					{ storageId: other.storageId, storagePath: other.storagePath },
					...(other.settings?.replication?.storages || []),
				],
			})),
			{ references: retained },
		];
		for (const { id, references } of owners) {
			if (id === plan.id) continue;
			for (const reference of references) {
				if (!reference.storageId) continue;
				const candidate =
					reference.storageId === storage.id
						? storage
						: await this.storageStore.getById(reference.storageId);
				if (!candidate || !isS3Storage(candidate.type)) continue;
				let scope: { authority: string; prefix: string };
				try {
					scope = s3RepositoryScope(
						candidate,
						reference.storagePath,
						decryptStorageCredentials(candidate, this.encryptionSecret)
					);
				} catch {
					throw new AppError(409, AGENT_S3_SCOPE_UNVERIFIED_MESSAGE);
				}
				if (agentS3ScopesOverlap(identity, scope)) throw new AppError(409, AGENT_S3_OVERLAP_MESSAGE);
			}
		}
	}

	private getSingleSource(sourceConfig: PlanSource): string {
		if (!Array.isArray(sourceConfig?.includes) || sourceConfig.includes.length !== 1) {
			throw new AppError(400, 'Remote filesystem backup requires exactly one source path.');
		}
		const source = sourceConfig.includes[0]?.trim() || '';
		validateAbsoluteLinuxPath(source);
		return source;
	}

	private getSafeExcludes(sourceConfig: PlanSource): string[] {
		try {
			const patterns = parseBackupExclusions(sourceConfig?.excludes ?? []);
			if (patterns.length) sourceResticExclusions(this.getSingleSource(sourceConfig), patterns);
			return patterns;
		} catch (error) {
			throw new AppError(
				400,
				error instanceof Error ? error.message : 'Invalid Backup Exclusions.'
			);
		}
	}

	/** SFTP storage keeps the existing allowlist; S3 storage uses the section 10.2 projection. */
	private async materializeRepositoryStorage(
		storageId: string,
		setPreparationStage?: SetPreparationStage
	): Promise<RepositoryTarget> {
		setPreparationStage?.('storage-lookup');
		const storage = await this.storageStore.getById(storageId);
		if (!storage || !isAgentS3StorageType(storage.type))
			return this.materializeSftpStorage(storageId, setPreparationStage);
		setPreparationStage?.('s3-storage-validation');
		let credentials: Record<string, string>;
		try {
			credentials = decryptStorageCredentials(storage, this.encryptionSecret);
		} catch {
			throw new AppError(500, 'Storage credentials could not be prepared for the remote agent.');
		}
		try {
			const { options, secrets } = agentS3RepositoryOptions(storage, credentials);
			return { type: 's3', options, secrets };
		} catch (error) {
			if (error instanceof AgentS3OptionError)
				setPreparationStage?.('s3-storage-validation', {
					rejectedField: error.field,
					ruleCategory: error.rule,
				});
			throw error;
		}
	}

	private async materializeSftpStorage(
		storageId: string,
		setPreparationStage?: SetPreparationStage
	): Promise<{
		type: 'sftp';
		options: Record<string, string>;
	}> {
		setPreparationStage?.('sftp-storage-lookup');
		const storage = await this.storageStore.getById(storageId);
		if (!storage || storage.type !== 'sftp') {
			throw new AppError(400, 'Remote filesystem backups currently require an SFTP destination.');
		}
		const encrypted = storage.credentials || {};
		const decrypted: Record<string, string> = {};
		setPreparationStage?.('sftp-credential-decryption');
		try {
			const crypt = new Cryptr(this.encryptionSecret);
			for (const [key, value] of Object.entries(encrypted)) {
				if (!SFTP_AGENT_OPTION_KEYS.has(key) || typeof value !== 'string') {
					throw new Error('unsupported SFTP credential');
				}
				decrypted[key] = crypt.decrypt(value);
			}
		} catch {
			throw new AppError(500, 'Storage credentials could not be prepared for the remote agent.');
		}
		const settings = storage.settings || {};
		const options: Record<string, string> = {};
		setPreparationStage?.('sftp-setting-allowlist');
		for (const [key, value] of Object.entries(settings)) {
			if (!isMeaningfulStorageValue(value)) continue;
			if (!SFTP_AGENT_OPTION_KEYS.has(key) || key === 'pass') {
				setPreparationStage?.('sftp-setting-allowlist', {
					rejectedField: key,
					ruleCategory: 'unsupported-field',
				});
				throw new AppError(
					400,
					'Remote filesystem backups support only SFTP host, port, username, and encrypted password credentials.'
				);
			}
		}
		setPreparationStage?.('sftp-option-validation');
		for (const [key, value] of Object.entries({ ...settings, ...decrypted })) {
			// The Storage UI keeps disabled boolean options (and zero-valued
			// numeric defaults) in the JSON when a user toggles them. They mean
			// "unset" for rclone and must not be mistaken for an unsafe option.
			// Meaningful unsupported options were already rejected above, so this
			// does not widen the agent allowlist.
			if (!isMeaningfulStorageValue(value)) continue;
			if (!SFTP_AGENT_OPTION_KEYS.has(key)) {
				setPreparationStage?.('sftp-option-validation', {
					rejectedField: key,
					ruleCategory: 'unsupported-field',
				});
				throw new AppError(400, 'Remote filesystem backup SFTP configuration is unsupported.');
			}
			const normalized = String(value).replace(/\r?\n/g, '\\n');
			if (normalized.length > 16_384) {
				setPreparationStage?.('sftp-option-validation', {
					rejectedField: key,
					ruleCategory: 'value-too-long',
				});
				throw new AppError(400, 'SFTP configuration contains an unsafe value.');
			}
			if (hasUnsafeControlCharacters(normalized)) {
				setPreparationStage?.('sftp-option-validation', {
					rejectedField: key,
					ruleCategory: 'unsafe-control-character',
				});
				throw new AppError(400, 'SFTP configuration contains an unsafe value.');
			}
			options[key] = normalized;
		}
		setPreparationStage?.('sftp-required-credentials');
		if (!options.host || !options.user || !options.pass) {
			throw new AppError(
				400,
				'Remote filesystem backups require SFTP host, username, and password credentials.'
			);
		}
		return { type: 'sftp', options };
	}
}
