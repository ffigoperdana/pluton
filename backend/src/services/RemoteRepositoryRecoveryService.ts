import crypto from 'crypto';
import {
	SnapshotComparisonCache,
	comparisonFailure,
	type ComparisonQuery,
} from '../utils/restic/SnapshotComparison';
import {
	comparisonEvidence,
	sameFilesystemScope,
	verifyComparisonRoots,
	SnapshotComparisonError,
	type ComparisonEvidence,
	type ComparisonDiagnostic,
} from '../utils/restic/SnapshotComparisonPolicy';
import fs from 'fs/promises';
import path from 'path';
import Cryptr from 'cryptr';
import { Readable, Writable } from 'stream';
import { pipeline } from 'stream/promises';
import { BackupStore } from '../stores/BackupStore';
import { PlanStore } from '../stores/PlanStore';
import { RestoreStore } from '../stores/RestoreStore';
import { AgentStore } from '../stores/AgentStore';
import { RemoteManagedRepositoryStore } from '../stores/RemoteManagedRepositoryStore';
import { Restore } from '../db/schema/restores';
import { RestoreConfig, RestoreStats } from '../types/restores';
import { SnapShotFile } from '../types/restic';
import { AppError, NotFoundError } from '../utils/AppError';
import { appPaths } from '../utils/AppPaths';
import {
	isPathWithin,
	normalizeLegacySnapshotPath,
	resolvePathWithin,
} from '../utils/legacySnapshotPath';
import { managedSnapshotPath, assertManagedRestorePath } from '../utils/managedSnapshotPath';
import { planLogger } from '../utils/logger';
import {
	fullSnapshotId,
	ManagedRepositoryAccessError,
	ManagedRepositorySession,
	ManagedRepositorySessionProvider,
	ManagedSftpAccess,
	type ManagedSnapshotNode,
} from '../utils/restic/ManagedSftpRepositorySession';
import { ManagedRepositorySessionRouter } from '../utils/restic/ManagedRepositorySessionRouter';
import { configService } from './ConfigService';
import {
	bindingDigest,
	TemporaryExportError,
	type ExportBinding,
} from '../utils/managedExport/ExportPolicy';
import { RemoteBackupService } from './RemoteBackupService';
import {
	checkRecoveryCancellation,
	recoveryArtifacts,
	RecoveryTestError,
	validateRestoredFiles,
	validateRecoveryArtifact,
} from '../utils/recoveryValidation';
import type { RecoveryStage } from '../types/recoveryTests';
import { ManagedDownloadPreparation } from './ManagedDownloadPreparation';
import { prepareManagedExport, streamManagedExport } from '../utils/restic/ManagedTarExport';
import {
	prepareManagedRestoreProof,
	type ManagedRestoreProof,
} from '../utils/restic/ManagedRestoreProof';
import type { ArchiveActivity } from '../utils/restic/ManagedSftpRepositorySession';
import type { ExportPerformance } from '../utils/managedExport/ExportPerformance';
import {
	managedExportMode,
	ManagedExportError,
	type ManagedExportMode,
	type ManagedExportSummary,
} from '../utils/restic/ManagedExportPolicy';
import {
	ManagedSnapshotIndex,
	ManagedSnapshotIndexCache,
	SNAPSHOT_INDEX_LIMITS,
	SnapshotIndexError,
	type PreparedIndexResult,
	type SnapshotPageQuery,
} from '../utils/restic/ManagedSnapshotIndex';

import {
	streamExactSnapshotFile,
	streamSelectedSnapshot,
	type SelectedDownloadHeaders,
} from '../utils/restic/SelectedSnapshotDownload';
import type { ManagedRestoreSummary } from '../utils/restic/ManagedSftpRepositorySession';
import {
	BackupPriorityError,
	type BackupPriority,
	type BackupPriorityParticipant,
} from './BackupPriorityGuard';

/** A Browse index or a comparison this server runs, for the activity list (docs/BACKUP_PRIORITY.md). */
export type RecoveryActivity =
	| {
			kind: 'snapshot-index';
			id: string;
			backupId?: string;
			source: 'browse' | 'prepared' | 'recovery';
			entries: number;
			elapsedMs: number;
			runNow: boolean;
			/** A download or a restore waits on this index, so it cannot be stopped. */
			inUse: boolean;
	  }
	| {
			kind: 'snapshot-comparison';
			id: string;
			backupId: string;
			previousBackupId: string;
			entries: number;
			elapsedMs: number;
	  };

/** Opaque activity ID of an index or comparison key: the key itself never leaves the server. */
const activityId = (kind: 'index' | 'comparison', key: string) =>
	crypto.createHash('sha256').update(`activity:${kind}:${key}`).digest('hex').slice(0, 32);

export type ManagedSnapshotFiles = {
	snapshotId: string;
	index: ManagedSnapshotIndex;
	readFile(itemPath: string, output: Writable): Promise<void>;
	/**
	 * Includes are exact paths, optionally ending in `/**\/<name>`, or
	 * `<dir>/<prefix>*\/**\/<name>`: below the children of `<dir>` whose names
	 * start with `<prefix>`. Everything else is literal.
	 */
	restoreFiles(includes: string[], target: string): Promise<ManagedRestoreSummary>;
};

export type RecoveryContext = {
	backupId: string;
	planId: string;
	storageId: string;
	repositoryId: string;
	snapshotId: string;
	sourcePaths: string[];
	access: ManagedSftpAccess;
};
type Selection = {
	files: ManagedSnapshotIndex | SnapShotFile[];
	includes: string[];
	/** Exact link paths a full restore leaves out (`skipLinks`); never with `includes`. */
	excludes: string[];
	/** Symbolic links in the selection, in path order (bounded), and how many were left out. */
	links: { paths: string[]; count: number; skipped: number };
	full: boolean;
	stats: RestoreStats;
};
/** Restic is passed one --exclude per skipped link; patterns are never accepted. */
const MAX_SKIPPED_LINKS = 1024;
const LISTED_LINKS = 100;

export type ManagedArchiveDownload = {
	fileName: string;
	export: ManagedExportSummary;
	streamTo: (destination: Writable, signal: AbortSignal, ready: () => void) => Promise<void>;
};

/**
 * Browse polls while a snapshot index builds. A large snapshot can index for longer
 * than the 15-minute window of the global request limiter, so later polls slow down:
 * once a second for 30 seconds, every 3 seconds until 5 minutes, then every 5 seconds.
 */
export function indexingRetryAfterMs(elapsedMs: number) {
	return elapsedMs < 30_000 ? 1000 : elapsedMs < 5 * 60_000 ? 3000 : 5000;
}

/** Snapshots smaller than this index quickly on demand and are not prepared. */
export const PREPARED_INDEX_MIN_ENTRIES = 100_000;

/** Files plus directories Restic recorded for a completed backup, or null if unknown. */
export function recordedSnapshotEntries(stats: unknown): number | null {
	const value = (key: string) => {
		const number = (stats as Record<string, unknown> | null | undefined)?.[key];
		return typeof number === 'number' && Number.isSafeInteger(number) && number >= 0
			? number
			: null;
	};
	const files = value('total_files_processed');
	if (files === null) return null;
	return ['dirs_new', 'dirs_changed', 'dirs_unmodified'].reduce(
		(total, key) => total + (value(key) ?? 0),
		files
	);
}

export type PreparedIndexAdmission =
	| { status: 'skipped'; reason: 'not-recoverable' | 'superseded' | 'small' | 'unrecorded' }
	| { status: 'busy' }
	| { status: 'failed' }
	| { status: 'started'; key: string; result: Promise<PreparedIndexResult> };

/**
 * Consumes managed Phase 4 metadata; never registers a Legacy repository, uses
 * the backup lifecycle executor, or issues commands to a source agent.
 */
export class RemoteRepositoryRecoveryService implements BackupPriorityParticipant {
	private readonly jobs = new Map<string, { controller: AbortController; done: Promise<void> }>();
	/** Plan ID to the key of its prepared index; in memory, like the indexes themselves. */
	private readonly preparedByPlan = new Map<string, string>();
	private readonly preparing = new Set<string>();
	private selectedDownloads = 0;
	private readonly downloads = new ManagedDownloadPreparation();
	private readonly indexes: ManagedSnapshotIndexCache;
	private readonly comparisons: SnapshotComparisonCache;
	private priority?: BackupPriority;
	/**
	 * Backups of the indexes being built, by index key: Browse builds wait and pause
	 * for backups unless started with "Run now" (docs/BACKUP_PRIORITY.md).
	 */
	private readonly indexOwners = new Map<
		string,
		{ backupId: string; source: 'browse' | 'prepared' | 'recovery'; runNow: boolean }
	>();

	constructor(
		private readonly repositories: RemoteManagedRepositoryStore,
		private readonly backups: BackupStore,
		private readonly plans: PlanStore,
		private readonly restores: RestoreStore,
		// getRepositoryAccessOptions chooses SFTP or S3 by the repository's storage type.
		// Callers that only provide the SFTP lookup keep the SFTP-only behaviour.
		private readonly remoteBackups: Pick<RemoteBackupService, 'getSftpRecoveryOptions'> &
			Partial<Pick<RemoteBackupService, 'getRepositoryAccessOptions'>>,
		private readonly agents: Pick<AgentStore, 'getAgentById'>,
		private readonly sessions: ManagedRepositorySessionProvider = new ManagedRepositorySessionRouter(),
		private readonly secret = configService.config.SECRET,
		private readonly stagingRoot = path.join(appPaths.getDataDir(), 'managed-remote-restores'),
		private readonly resolveReplica?: (
			backupId: string,
			planId?: string
		) => Promise<RecoveryContext>
	) {
		this.indexes = new ManagedSnapshotIndexCache(
			path.join(path.dirname(stagingRoot), 'managed-snapshot-indexes'),
			SNAPSHOT_INDEX_LIMITS,
			record => planLogger('snapshot-index').info(record, 'Managed snapshot cache lifecycle.')
		);
		this.comparisons = new SnapshotComparisonCache(
			path.join(path.dirname(stagingRoot), 'managed-snapshot-comparisons')
		);
	}

	/** Stop background metadata work and close disposable indexes during shutdown/tests. */
	async close() {
		await this.comparisons.close();
		await this.downloads.close();
		for (const job of this.jobs.values()) job.controller.abort();
		await Promise.allSettled([...this.jobs.values()].map(job => job.done));
		await this.indexes.close();
	}

	/** Backups come first: Browse indexes and comparisons wait for them (docs/BACKUP_PRIORITY.md). */
	setPriority(priority: BackupPriority) {
		this.priority = priority;
	}

	/**
	 * Stops the Browse index builds a backup now holds. A stopped build is discarded and
	 * Browse starts it again once nothing holds it; Restic keeps what it cached. Builds a
	 * download or a restore waits on, prepared builds and "Run now" builds keep running.
	 */
	async enforce(priority: BackupPriority) {
		const building = new Set(this.indexes.building().map(build => build.key));
		for (const [key, owner] of [...this.indexOwners]) {
			if (!building.has(key)) {
				this.indexOwners.delete(key);
				continue;
			}
			if (owner.source !== 'browse' || owner.runNow || !(await priority.held(owner.backupId)))
				continue;
			if (await this.indexes.defer(key).catch(() => false)) {
				this.indexOwners.delete(key);
				planLogger('snapshot-index').info({}, 'Browse index paused for a backup.');
			}
		}
	}

	/** Browse indexes and comparisons being built, for the activity list. */
	activity(): RecoveryActivity[] {
		const builds = this.indexes.building().map((build): RecoveryActivity => {
			const owner = this.indexOwners.get(build.key);
			return {
				kind: 'snapshot-index',
				id: activityId('index', build.key),
				...(owner ? { backupId: owner.backupId } : {}),
				source: build.prepared ? 'prepared' : owner?.source || 'recovery',
				entries: build.entries,
				elapsedMs: build.elapsedMs,
				runNow: !!owner?.runNow,
				inUse: build.readers > 0,
			};
		});
		const comparisons = this.comparisons.preparing().map(
			(job): RecoveryActivity => ({
				kind: 'snapshot-comparison',
				id: activityId('comparison', job.key),
				backupId: job.currentBackupId,
				previousBackupId: job.previousBackupId,
				entries: job.processedEntries,
				elapsedMs: Math.max(0, Date.now() - job.started),
			})
		);
		return [...builds, ...comparisons];
	}

	/**
	 * Stops, or keeps running despite backups, the index or comparison with this activity
	 * ID. Returns false when nothing has the ID; refuses an index a download or restore waits on.
	 */
	async act(id: string, action: 'stop' | 'run-now'): Promise<boolean> {
		for (const build of this.indexes.building()) {
			if (activityId('index', build.key) !== id) continue;
			const owner = this.indexOwners.get(build.key);
			if (action === 'run-now') {
				if (!owner || owner.source !== 'browse')
					throw new AppError(409, 'Only a Browse index waits for backups.');
				owner.runNow = true;
				return true;
			}
			if (build.readers > 0)
				throw new AppError(409, 'A download or a restore is waiting for this index.');
			if (build.prepared) {
				if (await this.indexes.preempt(build.key)) return true;
				throw new AppError(409, 'Browse is using this index, so it keeps running.');
			}
			if (!(await this.indexes.stop(build.key)))
				throw new AppError(409, 'This index can no longer be stopped.');
			return true;
		}
		for (const job of this.comparisons.preparing()) {
			if (activityId('comparison', job.key) !== id) continue;
			if (action === 'run-now')
				throw new AppError(409, 'A running comparison does not wait for backups.');
			await this.comparisons.cancel(job.key);
			return true;
		}
		return false;
	}

	/** Browse builds wait for backups; any other build is recorded for the activity list. */
	private ownIndex(
		key: string,
		backupId: string,
		source: 'browse' | 'prepared' | 'recovery',
		runNow = false
	) {
		const owner = this.indexOwners.get(key);
		if (owner) {
			if (runNow) owner.runNow = true;
			return;
		}
		if (this.indexOwners.size >= 64)
			for (const known of [...this.indexOwners.keys()])
				if (this.indexes.status(known) !== 'indexing') this.indexOwners.delete(known);
		if (this.indexOwners.size < 64) this.indexOwners.set(key, { backupId, source, runNow });
	}
	private async comparisonContext(backupId: string) {
		const current = await this.context(backupId);
		const unavailable = (diagnostic: ComparisonDiagnostic) => ({
			current,
			previous: undefined,
			key: undefined,
			currentEvidence: undefined,
			previousEvidence: undefined,
			skippedCandidates: 0,
			diagnostic,
		});
		const currentRow = await this.backups.getById(backupId);
		let currentEvidence: ComparisonEvidence;
		try {
			currentEvidence = comparisonEvidence(currentRow!);
		} catch {
			return unavailable('historical-metadata-incomplete');
		}
		const pinned = this.comparisons.find(backupId);
		if (pinned && pinned.binding.currentSnapshotId !== current.snapshotId)
			return unavailable('comparison-context-changed');
		const candidates = pinned
			? [await this.backups.getById(pinned.binding.previousBackupId)]
			: await this.backups.comparisonCandidates(currentRow!);
		let diagnostic: ComparisonDiagnostic = 'previous-snapshot-unavailable',
			skippedCandidates = 0;
		for (const candidate of candidates) {
			if (!candidate) {
				diagnostic = 'previous-snapshot-unavailable';
				continue;
			}
			if (!fullSnapshotId.safeParse(candidate.completionStats?.snapshot_id).success) {
				diagnostic = 'snapshot-identity-missing';
				skippedCandidates++;
				continue;
			}
			let previousEvidence: ComparisonEvidence;
			try {
				previousEvidence = comparisonEvidence(candidate);
			} catch {
				diagnostic = 'historical-metadata-incomplete';
				skippedCandidates++;
				continue;
			}
			if (!sameFilesystemScope(currentEvidence, previousEvidence)) {
				diagnostic = 'historical-source-scope-mismatch';
				skippedCandidates++;
				continue;
			}
			const previous = await this.context(candidate.id, current.planId);
			if (
				previous.repositoryId !== current.repositoryId ||
				previous.snapshotId === current.snapshotId
			) {
				diagnostic = 'repository-binding-changed';
				skippedCandidates++;
				continue;
			}
			const key = ManagedSnapshotIndexCache.key([
				current,
				previous,
				currentEvidence.fingerprint,
				previousEvidence.fingerprint,
			]);
			if (
				pinned &&
				(pinned.key !== key || pinned.binding.previousSnapshotId !== previous.snapshotId)
			)
				return unavailable('comparison-context-changed');
			return {
				current,
				previous,
				key,
				currentEvidence,
				previousEvidence,
				skippedCandidates: pinned?.binding.skippedCandidates ?? skippedCandidates,
				diagnostic: undefined,
			};
		}
		return unavailable(diagnostic);
	}
	private async assertComparisonEvidence(
		context: RecoveryContext,
		evidence: ComparisonEvidence,
		previous = false
	) {
		await this.assertCurrentContext(context);
		const row = await this.backups.getById(context.backupId);
		if (!row)
			throw new SnapshotComparisonError(
				previous ? 'previous-snapshot-unavailable' : 'snapshot-identity-missing',
				404
			);
		if (comparisonEvidence(row).fingerprint !== evidence.fingerprint)
			throw new SnapshotComparisonError('comparison-context-changed');
	}
	async comparison(
		backupId: string,
		action: 'start' | 'status' | 'cancel' | 'page',
		query: ComparisonQuery = {},
		retry = false,
		signal?: AbortSignal,
		runNow = false
	) {
		const {
			current,
			previous,
			key,
			currentEvidence,
			previousEvidence,
			skippedCandidates,
			diagnostic,
		} = await this.comparisonContext(backupId);
		// A new comparison waits while a backup uses the storage server (docs/BACKUP_PRIORITY.md).
		if (
			action === 'start' &&
			!runNow &&
			previous &&
			key &&
			this.comparisons.status(key).state !== 'preparing' &&
			(await this.priority?.held(backupId, previous.backupId))
		)
			throw new BackupPriorityError();
		if (!previous || !key || !currentEvidence || !previousEvidence) {
			const failure = new SnapshotComparisonError(diagnostic || 'historical-metadata-incomplete');
			return {
				state: 'unavailable' as const,
				reason: failure.message,
				failureDetail: failure.diagnostic,
				failureCategory: comparisonFailure(failure),
				failureStage: 'pair-selection' as const,
			};
		}
		const binding = {
			currentBackupId: backupId,
			previousBackupId: previous.backupId,
			currentSnapshotId: current.snapshotId,
			previousSnapshotId: previous.snapshotId,
			skippedCandidates,
		};
		if (action === 'start')
			return this.comparisons.start(
				key,
				binding,
				async (index, bounded) => {
					try {
						index.validationStage = 'current-index';
						await this.withIndex(
							current,
							async currentIndex => {
								index.validationStage = 'previous-index';
								await this.withIndex(
									previous,
									async previousIndex => {
										await this.sessions.withSession(
											current.access,
											async session => {
												index.validationStage = 'snapshot-verification';
												const a = await this.comparisonSnapshot(current, session);
												let b: Awaited<ReturnType<typeof this.comparisonSnapshot>>;
												try {
													b = await this.comparisonSnapshot(previous, session);
												} catch (error) {
													if (error instanceof AppError && error.statusCode === 404)
														throw new SnapshotComparisonError('previous-snapshot-unavailable', 404);
													throw error;
												}
												if (!session.diff)
													throw new SnapshotComparisonError('restic-diff-unavailable');
												index.validationStage = 'root-validation';
												index.compatibility = await verifyComparisonRoots(
													a,
													b,
													currentIndex,
													previousIndex,
													currentEvidence,
													previousEvidence,
													bounded
												);
												await this.assertComparisonEvidence(current, currentEvidence);
												await this.assertComparisonEvidence(previous, previousEvidence, true);
												await index.populate(
													currentIndex,
													previousIndex,
													consume =>
														session.diff!(previous.snapshotId, current.snapshotId, consume),
													bounded
												);
												index.validationStage = 'final-revalidation';
												await this.comparisonSnapshot(current, session);
												await this.comparisonSnapshot(previous, session);
												await this.assertComparisonEvidence(current, currentEvidence);
												await this.assertComparisonEvidence(previous, previousEvidence, true);
											},
											bounded
										);
									},
									bounded
								);
							},
							bounded
						);
					} catch (error) {
						if (
							error instanceof AppError &&
							error.statusCode === 404 &&
							index.validationStage === 'previous-index'
						)
							throw new SnapshotComparisonError('previous-snapshot-unavailable', 404);
						throw error;
					}
				},
				retry
			);
		if (action === 'cancel') return this.comparisons.cancel(key);
		const status = this.comparisons.status(key);
		// Polling never creates jobs or selects a replacement predecessor. Failed
		// jobs remain inspectable even when their remote snapshot is unavailable.
		if (status.state === 'ready' || action === 'page') {
			await this.sessions.withSession(
				current.access,
				async session => {
					await this.comparisonSnapshot(current, session);
					await this.comparisonSnapshot(previous, session);
					await this.assertComparisonEvidence(current, currentEvidence);
					await this.assertComparisonEvidence(previous, previousEvidence, true);
				},
				signal
			);
		}
		return action === 'page' ? this.comparisons.page(key, query) : { ...binding, ...status };
	}

	/** Read-only exact primary probe. No fallback decision is inferred from generic process failures. */
	async primaryAvailability(backupId: string, planId: string, signal: AbortSignal) {
		const context = await this.context(backupId, planId);
		await this.sessions.withSession(
			context.access,
			async session => {
				await session.probe?.();
				try {
					const snapshot = await this.verifySnapshot(context, session);
					if (
						snapshot.tags.filter(t => t.startsWith('pluton-plan-')).length !== 1 ||
						snapshot.tags.filter(t => t.startsWith('pluton-backup-')).length !== 1
					)
						throw new SnapshotComparisonError('snapshot-ownership-mismatch');
					await this.assertCurrentContext(context);
				} catch (error) {
					// A transport that connected successfully does not prove that a later
					// metadata deadline is a connectivity failure. Keep uncertain cases closed.
					if (error instanceof ManagedRepositoryAccessError && error.code === 'timeout')
						throw new ManagedRepositoryAccessError(
							'repository-unavailable',
							undefined,
							error.diagnostic
						);
					throw error;
				}
			},
			AbortSignal.any([signal, AbortSignal.timeout(15_000)])
		);
		return { snapshotId: context.snapshotId };
	}

	/** Metadata only. Source agent identity is checked in SQLite, never contacted. */
	async testBinding(backupId: string, planId?: string) {
		const context = await this.context(backupId, planId);
		return {
			planId: context.planId,
			backupId,
			repositoryId: context.repositoryId,
			snapshotId: context.snapshotId,
		};
	}

	/** Bounded read-only metadata preview. The authenticated completion receipt supplies
	 * engine/name/hash; the exact repository snapshot proves paths and sizes. SQL hash
	 * verification is deliberately still mandatory after restore, before any import. */
	async testMetadata(backupId: string, planId: string, snapshotId: string) {
		const context = await this.context(backupId, planId);
		if (context.snapshotId !== snapshotId)
			throw new RecoveryTestError('snapshot-validation', 'snapshot-binding-mismatch');
		const backup = await this.backups.getById(backupId);
		const entries = recoveryArtifacts(backup?.completionStats?.lifecycle);
		return this.withIndex(context, async files => {
			for (const entry of entries) {
				const file = files.get(entry.path);
				if (!file || file.type !== 'file' || file.size !== entry.bytes)
					throw new RecoveryTestError(
						'database-artifact-validation',
						'database-metadata-incomplete'
					);
			}
			for (const file of files) {
				if (
					file.type === 'file' &&
					file.path.startsWith('/pluton/database/') &&
					!entries.some(entry => entry.path === file.path)
				)
					throw new RecoveryTestError(
						'database-artifact-validation',
						'database-metadata-incomplete'
					);
			}
			const current = await this.context(backupId, planId);
			const currentBackup = await this.backups.getById(backupId);
			if (
				current.repositoryId !== context.repositoryId ||
				current.snapshotId !== snapshotId ||
				JSON.stringify(recoveryArtifacts(currentBackup?.completionStats?.lifecycle)) !==
					JSON.stringify(entries)
			)
				throw new RecoveryTestError('snapshot-validation', 'snapshot-binding-mismatch');
			return {
				planId,
				backupId,
				repositoryId: context.repositoryId,
				snapshotId,
				databases: entries,
			};
		});
	}

	/** Internal replica executor only. The caller owns an exclusive private workspace;
	 * full authenticated Restic TAR readback supplies per-file hashes and safe link proof.
	 * No production target, overwrite, import or repository mutation is accepted. */
	async replicaStage(
		binding: { backupId: string; planId: string; repositoryId: string; snapshotId: string },
		config: RestoreConfig,
		target: string,
		signal: AbortSignal,
		stage: (value: string, activity?: ArchiveActivity) => void,
		assertWorkspace: () => Promise<void>,
		maxBytes = 1024 ** 4
	) {
		if (!this.resolveReplica) throw new AppError(409, 'Replica source is not authorized.');
		this.validateConfig(config);
		if (config.target)
			throw new AppError(400, 'Replica recovery uses an isolated internal target.');
		if (config.skipLinks) throw new AppError(400, 'Replica recovery restores every entry.');
		const context = await this.context(binding.backupId, binding.planId);
		if (context.repositoryId !== binding.repositoryId || context.snapshotId !== binding.snapshotId)
			throw new RecoveryTestError('snapshot-validation', 'snapshot-binding-mismatch');
		stage('snapshot-indexing');
		return this.withIndex(
			context,
			async index => {
				index.assertExportEntries('full', true);
				const selection = this.select(index, config);
				if (
					!Number.isSafeInteger(selection.stats.total_bytes) ||
					selection.stats.total_bytes > maxBytes
				)
					throw new RecoveryTestError('staged-restore', 'workspace-size-limit');
				const empty = async () => {
					await assertWorkspace();
					const stat = await fs.lstat(target);
					if (!stat.isDirectory() || stat.isSymbolicLink() || (await fs.readdir(target)).length)
						throw new RecoveryTestError('staged-restore', 'unsafe-workspace');
				};
				await empty();
				const disk = await fs.statfs(target);
				if (disk.bavail * disk.bsize < selection.stats.total_bytes + 512 * 1024 ** 2)
					throw new RecoveryTestError('staged-restore', 'insufficient-space');
				const durable = index.exportProof(this.exportBinding(context), 'full');
				let proof: ManagedRestoreProof | undefined;
				try {
					await this.sessions.withSession(
						context.access,
						async session => {
							await this.verifySnapshot(context, session);
							await this.assertCurrentContext(context);
							stage('integrity-preparation', 'awaiting-archive-output');
							proof = await prepareManagedRestoreProof(index, session, durable, signal, activity =>
								stage('integrity-preparation', activity)
							);
							await empty();
							checkRecoveryCancellation(signal);
							stage('staged-restore');
							await session.restore(context.snapshotId, selection.includes, target);
							await assertWorkspace();
							stage('filesystem-validation');
							const measured = await validateRestoredFiles(selection.files, target, signal, proof);
							const backup = await this.backups.getById(context.backupId);
							const artifacts = recoveryArtifacts(backup?.completionStats?.lifecycle);
							const selected = (value: string) =>
								selection.files instanceof ManagedSnapshotIndex
									? selection.files.get(value)
									: selection.files.find(file => file.path === value);
							for (const artifact of artifacts)
								if (selected(artifact.path))
									await validateRecoveryArtifact(artifact, target, signal);
							stage('final-verification');
							await this.verifySnapshot(context, session);
							await this.assertCurrentContext(context);
							checkRecoveryCancellation(signal);
							return measured;
						},
						signal,
						{ restoreTimeoutMs: 60 * 60_000 }
					);
				} finally {
					(proof as ManagedRestoreProof | undefined)?.close();
				}
				return { stats: selection.stats, integrity: 'sha256-readback-and-restic-restore' as const };
			},
			signal,
			() => stage('snapshot-validation')
		);
	}

	/** Same allowlisted Phase 4 session/selection/restore, with a caller-owned private workspace. */
	async testRestore(
		binding: { backupId: string; planId: string; repositoryId: string; snapshotId: string },
		target: string,
		signal: AbortSignal,
		stage: (value: RecoveryStage) => void,
		assertWorkspace: () => Promise<void>,
		maxBytes = 1024 ** 4,
		cleanupWarning?: () => void
	) {
		stage('snapshot-validation');
		const context = await this.context(binding.backupId, binding.planId);
		if (context.snapshotId !== binding.snapshotId || context.repositoryId !== binding.repositoryId)
			throw new RecoveryTestError('snapshot-validation', 'snapshot-binding-mismatch');
		stage('repository-access');
		await assertWorkspace(); // before creating any temporary session credentials
		return this.withIndex(
			context,
			async listed =>
				this.sessions.withSession(
					context.access,
					async session => {
						stage('snapshot-validation');
						await this.verifySnapshot(context, session);
						try {
							listed.assertExportEntries('full', true);
						} catch {
							throw new RecoveryTestError('snapshot-validation', 'unsupported-snapshot-file');
						}
						const selection = this.select(listed, {
							target: '',
							overwrite: 'never',
							delete: false,
							includes: [],
							excludes: [],
						});
						const snapshot = await session.snapshot(context.snapshotId);
						// Restic paths may record Phase 5 dump files by their agent-private
						// absolute cwd, while the listing exposes /pluton/database/*.sql.
						// For historical rows use only directory sources proven by the exact
						// snapshot listing, never guess that every snapshot path is a source tree.
						const sources = context.sourcePaths.length
							? context.sourcePaths
							: snapshot.paths.filter(value => listed.get(value)?.type === 'dir');
						if (
							!sources.length ||
							sources.some(
								source =>
									!source.startsWith('/') ||
									!snapshot.paths.includes(source) ||
									listed.get(source)?.type !== 'dir'
							)
						)
							throw new RecoveryTestError('snapshot-validation', 'source-tree-missing');
						if (
							!Number.isSafeInteger(selection.stats.total_bytes) ||
							selection.stats.total_bytes > maxBytes
						)
							throw new RecoveryTestError('staged-restore', 'workspace-size-limit');
						await assertWorkspace();
						const stat = await fs.lstat(target);
						if (!stat.isDirectory() || stat.isSymbolicLink() || (await fs.readdir(target)).length)
							throw new RecoveryTestError('staged-restore', 'unsafe-workspace');
						const disk = await fs.statfs(target);
						if (disk.bavail * disk.bsize < selection.stats.total_bytes + 512 * 1024 ** 2)
							throw new RecoveryTestError('staged-restore', 'insufficient-space');
						stage('staged-restore');
						checkRecoveryCancellation(signal);
						const linkProof = listed.typeCounts().symlink
							? await prepareManagedRestoreProof(
									listed,
									session,
									listed.exportProof(this.exportBinding(context), 'full'),
									signal
								)
							: undefined;
						let measured: Awaited<ReturnType<typeof validateRestoredFiles>>;
						try {
							await assertWorkspace();
							if (
								!(await fs.lstat(target)).isDirectory() ||
								(await fs.lstat(target)).isSymbolicLink() ||
								(await fs.readdir(target)).length
							)
								throw new RecoveryTestError('staged-restore', 'unsafe-workspace');
							await session.restore(context.snapshotId, [], target);
							await assertWorkspace();
							stage('filesystem-validation');
							measured = await validateRestoredFiles(listed, target, signal, linkProof);
						} finally {
							linkProof?.close();
						}
						await this.verifySnapshot(context, session); // exact binding remains valid, not latest
						const current = await this.context(binding.backupId, binding.planId);
						if (
							current.snapshotId !== context.snapshotId ||
							current.repositoryId !== context.repositoryId
						)
							throw new RecoveryTestError('snapshot-validation', 'snapshot-binding-mismatch');
						for (const source of sources) {
							const stat = await fs.lstat(
								resolvePathWithin(target, managedSnapshotPath(source).slice(1))
							);
							if (!stat.isDirectory() || stat.isSymbolicLink())
								throw new RecoveryTestError('filesystem-validation', 'source-tree-missing');
						}
						return {
							...measured,
							sourceTrees: sources.length,
							integrity: 'restic-restore-and-structure' as const,
							databaseArtifactPaths: [...listed.databaseFiles()].map(node => node.path),
						};
					},
					signal,
					{
						restoreTimeoutMs: 24 * 60 * 60_000,
						temporaryRoot: path.dirname(target),
						cleanupWarning,
					}
				),
			signal
		);
	}

	/** Persistent DB restore stages ONLY the selected receipt-proven SQL file.
	 * No source-agent call, full filesystem restore, or repository mutation. */
	async databaseRestoreArtifact(
		binding: {
			backupId: string;
			planId: string;
			repositoryId: string;
			snapshotId: string;
			databaseId: string;
			sha256: string;
		},
		target: string,
		signal: AbortSignal,
		assertWorkspace: () => Promise<void>
	) {
		const metadata = await this.testMetadata(binding.backupId, binding.planId, binding.snapshotId);
		const entry = metadata.databases.find(value => value.databaseId === binding.databaseId);
		if (
			!entry ||
			entry.sha256 !== binding.sha256 ||
			metadata.repositoryId !== binding.repositoryId ||
			/[*?[\]\\]/.test(entry.path)
		)
			throw new RecoveryTestError('snapshot-validation', 'snapshot-binding-mismatch');
		const context = await this.context(binding.backupId, binding.planId);
		return this.withIndex(
			context,
			async files =>
				this.sessions.withSession(
					context.access,
					async session => {
						await assertWorkspace();
						await this.verifySnapshot(context, session);
						const selected = files.get(entry.path);
						if (!selected || selected.type !== 'file' || selected.size !== entry.bytes)
							throw new RecoveryTestError('snapshot-validation', 'snapshot-binding-mismatch');
						const stat = await fs.lstat(target),
							disk = await fs.statfs(target);
						if (!stat.isDirectory() || stat.isSymbolicLink() || (await fs.readdir(target)).length)
							throw new RecoveryTestError('staged-restore', 'unsafe-workspace');
						if (disk.bavail * disk.bsize < entry.bytes + 512 * 1024 ** 2)
							throw new RecoveryTestError('staged-restore', 'insufficient-space');
						checkRecoveryCancellation(signal);
						await session.restore(binding.snapshotId, [entry.path], target);
						await assertWorkspace();
						await validateRestoredFiles([selected], target, signal);
						await this.verifySnapshot(context, session);
						const current = await this.testMetadata(
							binding.backupId,
							binding.planId,
							binding.snapshotId
						);
						if (JSON.stringify(current) !== JSON.stringify(metadata))
							throw new RecoveryTestError('snapshot-validation', 'snapshot-binding-mismatch');
						return entry;
					},
					signal,
					{ restoreTimeoutMs: 60 * 60_000, temporaryRoot: path.dirname(target) }
				),
			signal
		);
	}

	async browse(backupId: string, replicationId?: string): Promise<SnapShotFile[]> {
		if (replicationId)
			throw new AppError(400, 'Remote recovery supports only the original managed repository.');
		const context = await this.context(backupId);
		return this.withIndex(context, index => {
			if (index.count > SNAPSHOT_INDEX_LIMITS.compatibilityEntries)
				throw new SnapshotIndexError('pagination-required');
			return [...index];
		});
	}

	async browsePage(backupId: string, query: SnapshotPageQuery, signal?: AbortSignal) {
		const context = await this.context(backupId);
		const key = this.indexKey(context);
		if (signal?.aborted) throw new SnapshotIndexError('cancelled');
		if (query.retry) await this.indexes.retry(key);
		const failure = this.indexes.failure(key);
		if (failure) throw failure;
		const state = this.indexes.status(key);
		if (state === 'missing' || state === 'indexing') {
			if (await this.heldIndex(state, backupId, query.runNow))
				return {
					status: 'indexing' as const,
					retryAfterMs: 5000,
					indexedEntries: 0,
					elapsedMs: 0,
					held: true as const,
				};
			await this.indexes.start(
				key,
				(append, buildSignal) => this.populateIndex(context, append, buildSignal),
				true
			);
			this.ownIndex(key, backupId, 'browse', query.runNow);
			const elapsedMs = this.indexes.inspect(key)?.elapsedMs || 0;
			return {
				status: 'indexing' as const,
				retryAfterMs: indexingRetryAfterMs(elapsedMs),
				indexedEntries: this.indexes.inspect(key)?.entries || 0,
				elapsedMs,
			};
		}
		return this.withIndex(
			context,
			index => ({ ...index.page(query), snapshotId: context.snapshotId }),
			signal
		);
	}

	/** A missing Browse index is not started while a backup uses its storage server. */
	private async heldIndex(state: string, backupId: string, runNow = false) {
		return state === 'missing' && !runNow && !!(await this.priority?.held(backupId));
	}

	/** Admit only local authorization/binding work; client disconnect never owns the job. */
	async prepareDownload(
		backupId: string,
		replicationId?: string,
		signal?: AbortSignal,
		exportMode: ManagedExportMode = 'full'
	) {
		const mode = managedExportMode(exportMode);
		if (replicationId)
			throw new AppError(400, 'Remote downloads support only the original managed repository.');
		const context = await this.context(backupId);
		if (signal?.aborted) throw new SnapshotIndexError('cancelled');
		const key = this.indexKey(context);
		const job = this.downloads.start(
			`${key}:${mode}`,
			async (jobSignal, stage) => {
				const started = performance.now();
				try {
					stage('indexing');
					await this.indexes.retry(key); // Only an explicit POST may retry a failed build.
					return await this.withIndex(
						context,
						async index => {
							index.assertExportEntries(mode);
							const proof = index.exportProof(this.exportBinding(context), mode);
							const verified = await this.sessions.withSession(
								context.access,
								async session => {
									await this.verifySnapshot(context, session);
									return prepareManagedExport(index, session, proof, jobSignal);
								},
								jobSignal
							);
							await this.assertCurrentContext(context);
							return { proof: this.indexes.inspect(key)!.generation, export: verified };
						},
						jobSignal,
						() => stage('validating')
					);
				} finally {
					try {
						planLogger('download-preparation').info(
							{
								event: 'download_preparation',
								stage: 'complete',
								durationMs: Math.round(performance.now() - started),
								entries: this.indexes.inspect(key)?.entries || 0,
							},
							'Managed download preparation timing.'
						);
					} catch {
						/* Timing cannot change the preparation outcome. */
					}
				}
			},
			proof => {
				const cached = this.indexes.inspect(key);
				return cached?.state === 'ready' && cached.generation === proof;
			},
			mode
		);
		return {
			streaming: true,
			preparation: this.downloads.status(job, job.id, this.indexes.inspect(key)?.entries),
		};
	}

	async downloadPreparation(
		backupId: string,
		id: string,
		cancel = false,
		exportMode: ManagedExportMode = 'full'
	) {
		const mode = managedExportMode(exportMode);
		const context = await this.context(backupId);
		const key = this.indexKey(context);
		const job = this.downloads.get(`${key}:${mode}`, id);
		const telemetry = this.indexes.inspect(key);
		if (
			job?.state === 'ready' &&
			(telemetry?.state !== 'ready' || telemetry.generation !== job.proof)
		)
			this.downloads.expire(job);
		if (job && cancel) this.downloads.cancel(job);
		return this.downloads.status(job, id, telemetry?.entries, mode);
	}

	async download(
		backupId: string,
		preparationId?: string,
		exportMode: ManagedExportMode = 'full'
	): Promise<ManagedArchiveDownload> {
		const mode = managedExportMode(exportMode);
		const context = await this.context(backupId);
		const key = this.indexKey(context);
		if (!preparationId) throw new AppError(409, 'Prepare this snapshot before downloading.');
		const job = this.downloads.get(`${key}:${mode}`, preparationId);
		if (
			!job ||
			job.state !== 'ready' ||
			!job.proof ||
			job.export?.mode !== mode ||
			this.indexes.inspect(key)?.generation !== job.proof
		)
			throw new AppError(
				409,
				'Download preparation is not ready or expired. Prepare this snapshot again.'
			);
		const proof = job.proof;
		const safeId = context.backupId.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80) || 'snapshot';
		return {
			fileName: `backup-${safeId}${mode === 'regular-files' ? '-regular-files' : ''}.tar`,
			export: job.export,
			streamTo: async (destination, signal, ready) => {
				let stage = 'metadata-validation';
				const deadline = new AbortController();
				const timer = setTimeout(() => deadline.abort(), 15_000);
				timer.unref();
				const boundedSignal = AbortSignal.any([signal, deadline.signal]);
				try {
					await this.indexes.useReady(key, proof, async index => {
						if (job.state !== 'ready')
							throw new AppError(409, 'Download preparation is no longer ready.');
						const verified = index.exportProof(this.exportBinding(context), mode);
						if (!verified.summary || verified.summary.manifestSha256 !== job.export!.manifestSha256)
							throw new ManagedExportError('export-proof-missing');
						stage = 'repository-read';
						await this.sessions.withSession(
							context.access,
							async session => {
								await this.downloadTiming('snapshot-verification', () =>
									this.verifySnapshot(context, session)
								);
								await this.assertCurrentContext(context);
								if (boundedSignal.aborted) throw new ManagedRepositoryAccessError('cancelled');
								clearTimeout(timer);
								stage = 'archive-stream';
								ready(); // headers are set only after exact snapshot/binding validation
								await streamManagedExport(index, session, verified, destination, boundedSignal);
							},
							boundedSignal
						);
					});
				} catch (error) {
					const safe =
						deadline.signal.aborted && !signal.aborted
							? new ManagedRepositoryAccessError('timeout')
							: error instanceof AppError
								? error
								: new ManagedRepositoryAccessError('execution-failed');
					planLogger('download', context.planId, context.backupId).warn(
						{
							event: 'remote_download_failed',
							stage,
							// Destroying HTTP after a server failure also aborts its signal.
							// Preserve the known failure instead of relabeling it cancellation.
							code:
								safe instanceof ManagedRepositoryAccessError
									? safe.code
									: safe instanceof SnapshotIndexError
										? safe.reason
										: signal.aborted
											? 'cancelled'
											: 'validation-failed',
						},
						'Remote download failed.'
					);
					throw safe;
				} finally {
					clearTimeout(timer);
				}
			},
		};
	}

	async downloadItem(
		backupId: string,
		itemPath: string,
		output: Writable,
		signal: AbortSignal,
		headers: (value: SelectedDownloadHeaders) => void,
		headOnly = false
	) {
		if (this.selectedDownloads >= 2) throw new AppError(429, 'Snapshot item downloads are busy.');
		this.selectedDownloads++;
		try {
			managedSnapshotPath(itemPath);
			const context = await this.context(backupId);
			await this.withIndex(
				context,
				index =>
					this.sessions.withSession(
						context.access,
						async session => {
							await this.verifySnapshot(context, session);
							await this.assertCurrentContext(context);
							await streamSelectedSnapshot(
								index,
								session,
								this.exportBinding(context),
								itemPath,
								output,
								signal,
								headers,
								headOnly
							);
							await this.verifySnapshot(context, session);
							await this.assertCurrentContext(context);
						},
						signal
					),
				signal
			);
		} finally {
			this.selectedDownloads--;
		}
	}
	/**
	 * Read-only lease on the exact metadata index of a managed snapshot, verified
	 * like every other index consumer (builds it when needed). The index must not
	 * be used after `consume` settles.
	 */
	async withSnapshotIndex<T>(
		backupId: string,
		consume: (index: ManagedSnapshotIndex) => Promise<T> | T,
		signal?: AbortSignal
	): Promise<T> {
		const context = await this.context(backupId);
		return this.withIndex(context, consume, signal);
	}
	/**
	 * Starts (never waits for) the verified metadata index of a managed snapshot,
	 * like Browse paging does, and reports whether it is ready.
	 */
	async snapshotIndexStatus(backupId: string, retry = false, runNow = false) {
		const context = await this.context(backupId);
		const key = this.indexKey(context);
		if (retry) await this.indexes.retry(key);
		const failure = this.indexes.failure(key);
		if (failure) throw failure;
		const state = this.indexes.status(key);
		if (state === 'missing' || state === 'indexing') {
			if (await this.heldIndex(state, backupId, runNow))
				return {
					status: 'indexing' as const,
					snapshotId: context.snapshotId,
					entries: 0,
					elapsedMs: 0,
					held: true,
				};
			await this.indexes.start(
				key,
				(append, buildSignal) => this.populateIndex(context, append, buildSignal),
				true
			);
			this.ownIndex(key, backupId, 'browse', runNow);
			return {
				status: 'indexing' as const,
				snapshotId: context.snapshotId,
				entries: this.indexes.inspect(key)?.entries || 0,
				elapsedMs: this.indexes.inspect(key)?.elapsedMs || 0,
			};
		}
		return { status: 'ready' as const, snapshotId: context.snapshotId };
	}

	/**
	 * Background preparation after a backup (PreparedSnapshotIndexService): only the
	 * latest completed backup of its plan, and only a snapshot large enough to be slow
	 * on demand. Uses the same verified context and key as Browse, so Browse finds the
	 * prepared index. Never waits for the build; the queue awaits `result`.
	 */
	async prepareSnapshotIndex(backupId: string): Promise<PreparedIndexAdmission> {
		let context: RecoveryContext;
		try {
			context = await this.context(backupId);
		} catch {
			return { status: 'skipped', reason: 'not-recoverable' };
		}
		const backup = await this.backups.getById(backupId);
		const planId = backup?.planId;
		if (!backup || !planId) return { status: 'skipped', reason: 'not-recoverable' };
		const [latest] = await this.backups.completedNear(planId, new Date(), 1);
		if (latest && latest.id !== backupId) return { status: 'skipped', reason: 'superseded' };
		const entries = recordedSnapshotEntries(backup.completionStats);
		if (entries === null) return { status: 'skipped', reason: 'unrecorded' };
		if (entries < PREPARED_INDEX_MIN_ENTRIES) return { status: 'skipped', reason: 'small' };
		const key = this.indexKey(context);
		let admission: Awaited<ReturnType<ManagedSnapshotIndexCache['prepare']>>;
		try {
			admission = await this.indexes.prepare(key, (append, signal) =>
				this.populateIndex(context, append, signal)
			);
		} catch (error) {
			return error instanceof SnapshotIndexError &&
				(error.reason === 'build-busy' || error.reason === 'cache-active')
				? { status: 'busy' }
				: { status: 'failed' };
		}
		this.ownIndex(key, backupId, 'prepared');
		const result = admission.result.then(async outcome => {
			if (outcome === 'ready') {
				// The plan's previous prepared snapshot gives up its slot once this one is ready.
				const previous = this.preparedByPlan.get(planId);
				this.preparedByPlan.set(planId, key);
				if (previous && previous !== key)
					await this.indexes.release(previous).catch(() => undefined);
			}
			return outcome;
		});
		return { status: 'started', key, result };
	}

	/** Stops a prepared build nobody has asked for, for example when a backup starts. */
	async preemptPreparedIndex(key: string) {
		return this.indexes.preempt(key).catch(() => false);
	}

	/**
	 * Read-only access to exact files of a verified managed snapshot: the index,
	 * raw file streams (`restic dump` of one regular file at its indexed size)
	 * and a restore of include patterns into an empty caller-owned directory.
	 * Snapshot identity and ownership are verified before and after `consume`;
	 * nothing is written to the repository.
	 */
	async withSnapshotFiles<T>(
		backupId: string,
		consume: (files: ManagedSnapshotFiles) => Promise<T>,
		signal: AbortSignal,
		limits?: { restoreTimeoutMs: number; temporaryRoot?: string }
	): Promise<T> {
		const context = await this.context(backupId);
		return this.withIndex(
			context,
			index =>
				this.sessions.withSession(
					context.access,
					async session => {
						await this.verifySnapshot(context, session);
						await this.assertCurrentContext(context);
						const result = await consume({
							snapshotId: context.snapshotId,
							index,
							readFile: (itemPath, output) =>
								streamExactSnapshotFile(
									index,
									session,
									context.snapshotId,
									itemPath,
									output,
									signal
								),
							restoreFiles: async (includes, target) => {
								for (const include of includes) {
									// `<dir>/<prefix>*/**/<name>` is checked as the path `<dir>/<name>` and
									// the name `<prefix>_`, so a prefix such as `.` stays a valid name.
									const prefixed = /^(\/.*)\/([^/]+)\*\/\*\*\/([^/]+)$/.exec(include);
									const literals = prefixed
										? [`${prefixed[1]}/${prefixed[3]}`, `${prefixed[1]}/${prefixed[2]}_`]
										: [include.replace(/\/\*\*\/(?=[^/]+$)/, '/')];
									for (const literal of literals) {
										if (/[*?[\]\\]/.test(literal))
											throw new AppError(400, 'Unsupported snapshot restore filter.');
										managedSnapshotPath(literal);
									}
								}
								const stat = await fs.lstat(target);
								if (
									!stat.isDirectory() ||
									stat.isSymbolicLink() ||
									(await fs.readdir(target)).length
								)
									throw new AppError(
										409,
										'The restore workspace must be an empty private directory.'
									);
								signal.throwIfAborted();
								return session.restore(context.snapshotId, includes, target);
							},
						});
						await this.verifySnapshot(context, session);
						await this.assertCurrentContext(context);
						return result;
					},
					signal,
					limits
				),
			signal
		);
	}
	async downloadManifest(
		backupId: string,
		preparationId: string,
		mode: ManagedExportMode = 'full'
	): Promise<ManagedArchiveDownload> {
		const download = await this.download(backupId, preparationId, mode);
		const context = await this.context(backupId);
		const key = this.indexKey(context);
		const generation = this.downloads.get(`${key}:${mode}`, preparationId)!.proof!;
		return {
			fileName: download.fileName.replace(/\.tar$/, '.manifest.jsonl'),
			export: download.export,
			streamTo: (destination, signal, ready) =>
				this.indexes.useReady(key, generation, async index => {
					if (this.downloads.get(`${key}:${mode}`, preparationId)?.state !== 'ready')
						throw new ManagedExportError('export-proof-missing');
					const proof = index.exportProof(this.exportBinding(context), mode);
					if (!proof.summary || proof.summary.manifestSha256 !== download.export!.manifestSha256)
						throw new ManagedExportError('export-proof-missing');
					await this.sessions.withSession(
						context.access,
						session => this.verifySnapshot(context, session),
						signal
					);
					await this.assertCurrentContext(context);
					signal.throwIfAborted();
					ready();
					await pipeline(Readable.from(proof.manifestLines()), destination, { end: false, signal });
				}),
		};
	}

	/** Durable export consumers get the same verified archive contract without the
	 * browser preparation's short TTL. The index remains leased until consumption. */
	async exportBindingFor(backupId: string, mode: ManagedExportMode): Promise<ExportBinding> {
		const context = await this.context(backupId);
		const backup = await this.backups.getById(backupId);
		return {
			backupId,
			planId: context.planId,
			sourceId: backup!.sourceId,
			repositoryId: context.repositoryId,
			snapshotId: context.snapshotId,
			mode: managedExportMode(mode),
		};
	}
	async withVerifiedExport<T>(
		binding: ExportBinding,
		signal: AbortSignal,
		consume: (archive: ManagedArchiveDownload) => Promise<T>,
		observe?: (value: Partial<ExportPerformance>) => void
	): Promise<T> {
		if (
			bindingDigest(await this.exportBindingFor(binding.backupId, binding.mode)) !==
			bindingDigest(binding)
		)
			throw new TemporaryExportError('binding-changed');
		const context = await this.context(binding.backupId);
		if (
			context.backupId !== binding.backupId ||
			context.planId !== binding.planId ||
			context.repositoryId !== binding.repositoryId ||
			context.snapshotId !== binding.snapshotId
		)
			throw new TemporaryExportError('binding-changed');
		// Each invocation belongs to an explicitly admitted POST. Match Standard
		// Download's retry semantics without retrying an archive in the background.
		await this.indexes.retry(this.indexKey(context));
		const started = performance.now();
		const report = (value: Partial<ExportPerformance>) => {
			try {
				observe?.(value);
			} catch {
				/* Diagnostics only. */
			}
		};
		report({ phase: 'indexing' });
		return this.withIndex(
			context,
			async index => {
				report({
					phase: 'archive-validation',
					indexingMs: performance.now() - started,
					indexedEntries: index.count,
				});
				const validating = performance.now();
				index.assertExportEntries(binding.mode);
				const proof = index.exportProof(this.exportBinding(context), binding.mode);
				const summary = await this.sessions.withSession(
					context.access,
					async session => {
						await this.verifySnapshot(context, session);
						return prepareManagedExport(index, session, proof, signal);
					},
					signal
				);
				await this.assertCurrentContext(context);
				report({ archiveValidationMs: performance.now() - validating });
				return consume({
					fileName: `backup-${binding.backupId.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80)}${binding.mode === 'regular-files' ? '-regular-files' : ''}.tar`,
					export: summary,
					streamTo: async (destination, transferSignal, ready) => {
						await this.sessions.withSession(
							context.access,
							async session => {
								await this.verifySnapshot(context, session);
								await this.assertCurrentContext(context);
								transferSignal.throwIfAborted();
								ready();
								await streamManagedExport(
									index,
									session,
									proof,
									destination,
									transferSignal,
									report
								);
							},
							transferSignal
						);
					},
				});
			},
			signal
		);
	}

	async preview(backupId: string, config: RestoreConfig, planId?: string) {
		this.validateConfig(config);
		const context = await this.context(backupId, planId);
		return this.withIndex(context, async index => {
			const selection = this.select(index, config);
			const byType: Record<string, number> = {};
			if (selection.files instanceof ManagedSnapshotIndex) {
				Object.assign(byType, selection.files.typeCounts());
				if (selection.links.skipped) delete byType.symlink;
			} else for (const file of selection.files) byType[file.type] = (byType[file.type] || 0) + 1;
			return {
				stats: selection.stats,
				// The staged wizard never loads the inventory; these are its only counts.
				// Directories include the ancestors a granular restore materializes.
				counts: {
					full: selection.full,
					files: byType.file || 0,
					directories: byType.dir || 0,
					links: byType.symlink || 0,
					entries: Object.values(byType).reduce((sum, n) => sum + n, 0),
					totalEntries: index.count,
					// Where the selection's links are (first 100), whether restored or skipped.
					skippedLinks: selection.links.skipped,
					linkPaths: selection.links.paths,
				},
				// Preview totals describe the complete selection; the display is bounded.
				files: Array.from(this.previewFiles(selection.files, !!selection.links.skipped), file => ({
					...file,
					action: 'restored',
				})),
				truncated:
					(selection.files instanceof ManagedSnapshotIndex
						? selection.files.count
						: selection.files.length) > SNAPSHOT_INDEX_LIMITS.compatibilityEntries,
			};
		});
	}

	async restore(backupId: string, config: RestoreConfig, planId?: string): Promise<string> {
		this.validateConfig(config);
		if (this.preparing.has(backupId))
			throw new AppError(409, 'A staged restoration is already in progress.');
		this.preparing.add(backupId);
		let workspace: string | undefined;
		try {
			if (await this.restores.isRestoreRunning(backupId))
				throw new AppError(409, 'A restoration is already in progress.');
			const context = await this.context(backupId, planId);
			// Full manifests are reacquired under a lease by the running restore job.
			const selection = await this.withIndex(context, index => this.select(index, config));
			const id = crypto.randomBytes(12).toString('hex');
			workspace = await this.createWorkspace(id);
			const filesRoot = path.join(workspace, 'files');
			await fs.mkdir(filesRoot, { mode: 0o700 });
			const target = config.target ? resolvePathWithin(filesRoot, config.target) : filesRoot;
			await fs.mkdir(target, { recursive: true, mode: 0o700 });
			await this.assertWorkspace(id, workspace);
			if (!isPathWithin(await fs.realpath(workspace), await fs.realpath(target)))
				throw new AppError(400, 'Invalid staging destination.');
			const capacity = await fs.statfs(target);
			if (
				!Number.isSafeInteger(selection.stats.total_bytes) ||
				capacity.bavail * capacity.bsize < selection.stats.total_bytes + 512 * 1024 ** 2
			)
				throw new AppError(409, 'Insufficient space for the staged restoration.');
			const row = await this.restores.create({
				id,
				backupId,
				planId: context.planId,
				storageId: context.storageId,
				// This restore executes on the server, so existing startup recovery
				// correctly fails interrupted jobs, not source-agent work.
				sourceId: 'main',
				sourceType: 'device',
				method: 'backup',
				status: 'started',
				inProgress: true,
				taskStats: { ...selection.stats, files_restored: 0, bytes_restored: 0 },
				config: {
					target,
					overwrite: 'never',
					includes: config.includes || [],
					excludes: config.excludes || [],
					delete: false,
					...(selection.links.skipped ? { skipLinks: true } : {}),
					stagingOnly: true,
					snapshotId: context.snapshotId,
				},
			});
			if (!row) throw new AppError(500, 'Could not persist the staged restoration.');
			const controller = new AbortController();
			const jobWorkspace = workspace;
			const done = this.withIndex(
				context,
				index =>
					this.runRestore(
						id,
						jobWorkspace,
						target,
						context,
						this.select(index, config),
						controller.signal,
						index
					),
				controller.signal
			).catch(async () => {
				// A binding/index failure before runRestore must also settle the durable job.
				await this.removeWorkspace(id, jobWorkspace);
				await this.restores.update(id, {
					status: controller.signal.aborted ? 'cancelled' : 'failed',
					inProgress: false,
					errorMsg: 'Internal staged restore failed (snapshot-validation).',
				});
			});
			this.jobs.set(id, { controller, done });
			void done
				.finally(() => this.jobs.delete(id))
				.catch(() => {
					planLogger('restore', context.planId, context.backupId).warn(
						{
							event: 'remote_staged_restore_persistence_failed',
							restoreId: id,
							code: 'result-persistence-failed',
						},
						'Staged restore status could not be persisted.'
					);
				});
			workspace = undefined; // the running job now owns cleanup
			return id;
		} catch (error) {
			if (workspace)
				await this.removeWorkspace(path.basename(workspace).slice('restore-'.length), workspace);
			if (error instanceof AppError) throw error;
			throw new AppError(500, 'Could not prepare the internal staged restoration.');
		} finally {
			this.preparing.delete(backupId);
		}
	}

	async cancel(row: Restore) {
		const job = this.jobs.get(row.id);
		if (job) {
			job.controller.abort();
			await job.done;
		} else if (row.inProgress)
			await this.restores.update(row.id, { status: 'cancelled', inProgress: false });
		return { success: true, result: 'Staged restore stopped.' };
	}

	progress(row: Restore) {
		return {
			planId: row.planId,
			backupId: row.backupId,
			restoreId: row.id,
			events: [
				{
					phase: row.inProgress ? 'restore' : 'finished',
					completed: !row.inProgress,
					timestamp: new Date().toISOString(),
					action: row.inProgress
						? 'RESTORE_OPERATION_START'
						: row.status === 'completed'
							? 'TASK_COMPLETED'
							: row.status === 'cancelled'
								? 'TASK_CANCELLED'
								: 'TASK_FAILED',
					message:
						row.errorMsg ||
						(row.inProgress
							? 'Restoring into internal server staging.'
							: 'Staged restoration finished.'),
					resticData: {
						...row.taskStats,
						message_type: row.status === 'completed' ? 'summary' : 'status',
						percent_done: row.status === 'completed' ? 1 : 0,
					},
					progress: {
						totalFilesProcessed: row.taskStats?.total_files || 0,
						filesProcessed: row.taskStats?.files_restored || 0,
						totalBytesProcessed: row.taskStats?.total_bytes || 0,
						bytesProcessed: row.taskStats?.bytes_restored || 0,
					},
				},
			],
			status: row.status,
			success: row.status === 'completed',
		};
	}

	async stats(row: Restore) {
		if (row.status !== 'completed')
			return { success: false, result: 'Staged restore results are not available.' };
		const workspace = this.workspacePath(row.id);
		await this.assertWorkspace(row.id, workspace);
		try {
			const file = path.join(workspace, 'stats.json');
			const stat = await fs.lstat(file);
			if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 32 * 1024 * 1024)
				throw new Error('invalid artifact');
			return { success: true, result: JSON.parse(await fs.readFile(file, 'utf8')) };
		} catch {
			throw new AppError(404, 'Staged restore results are unavailable.');
		}
	}

	private async context(backupId: string, expectedPlanId?: string): Promise<RecoveryContext> {
		if (this.resolveReplica) return this.resolveReplica(backupId, expectedPlanId);
		const backup = await this.backups.getById(backupId);
		if (!backup || !backup.planId) throw new NotFoundError('Backup not found.');
		if (expectedPlanId !== undefined && expectedPlanId !== backup.planId)
			throw new AppError(400, 'Backup does not belong to the requested plan.');
		if (
			!RemoteBackupService.isRemoteFilesystemPlan(backup) ||
			backup.method !== 'backup' ||
			backup.status !== 'completed' ||
			backup.inProgress ||
			backup.success === false
		) {
			throw new AppError(400, 'Only completed remote filesystem backups can be recovered.');
		}
		const plan = await this.plans.getById(backup.planId);
		const repository = await this.repositories.getByPlanId(backup.planId);
		const agent = repository ? await this.agents.getAgentById(repository.agentId) : null;
		if (
			!plan ||
			!repository ||
			!repository.initializedAt ||
			repository.planId !== plan.id ||
			!agent ||
			agent.deviceId !== backup.sourceId ||
			plan.sourceId !== backup.sourceId ||
			plan.sourceType !== backup.sourceType ||
			plan.method !== 'backup' ||
			repository.storageId !== backup.storageId ||
			plan.storageId !== backup.storageId ||
			repository.storagePath !== backup.storagePath ||
			plan.storagePath !== backup.storagePath
		) {
			throw new SnapshotComparisonError('repository-binding-changed');
		}
		const snapshotId = backup.completionStats?.snapshot_id;
		if (!fullSnapshotId.safeParse(snapshotId).success)
			throw new SnapshotComparisonError('snapshot-identity-missing');
		let password: string;
		let options: Record<string, string>;
		try {
			password = new Cryptr(this.secret).decrypt(repository.encryptedPassword);
			options = this.remoteBackups.getRepositoryAccessOptions
				? await this.remoteBackups.getRepositoryAccessOptions(repository.storageId)
				: await this.remoteBackups.getSftpRecoveryOptions(repository.storageId);
		} catch {
			throw new ManagedRepositoryAccessError('credentials-unavailable');
		}
		return {
			backupId,
			planId: plan.id,
			storageId: repository.storageId,
			repositoryId: repository.id,
			snapshotId: snapshotId!,
			sourcePaths: [
				...(backup.completionStats?.sourcePaths || backup.sourceConfig?.includes || []),
			],
			access: { options, password, repositoryPath: repository.storagePath },
		};
	}

	private async verifySnapshot(context: RecoveryContext, session: ManagedRepositorySession) {
		const snapshot = await session.snapshot(context.snapshotId);
		if (
			snapshot.id !== context.snapshotId ||
			!snapshot.tags.includes(`pluton-plan-${context.planId}`) ||
			!snapshot.tags.includes(`pluton-backup-${context.backupId}`)
		) {
			throw new SnapshotComparisonError('snapshot-ownership-mismatch');
		}
		return snapshot;
	}

	/** Comparison requires one unambiguous owner; other recovery contracts stay unchanged. */
	private async comparisonSnapshot(context: RecoveryContext, session: ManagedRepositorySession) {
		const snapshot = await this.verifySnapshot(context, session);
		if (
			snapshot.tags.filter(tag => tag.startsWith('pluton-plan-')).length !== 1 ||
			snapshot.tags.filter(tag => tag.startsWith('pluton-backup-')).length !== 1
		)
			throw new SnapshotComparisonError('snapshot-ownership-mismatch');
		return snapshot;
	}

	private exportBinding(context: RecoveryContext) {
		return {
			backupId: context.backupId,
			repositoryId: context.repositoryId,
			snapshotId: context.snapshotId,
		};
	}
	private indexKey(context: RecoveryContext) {
		// Credentials are hashed in memory, never persisted in metadata or logs.
		return ManagedSnapshotIndexCache.key(context);
	}
	private async assertCurrentContext(context: RecoveryContext) {
		if (
			this.indexKey(await this.context(context.backupId, context.planId)) !== this.indexKey(context)
		)
			throw new SnapshotComparisonError('comparison-context-changed');
	}
	private async populateIndex(
		context: RecoveryContext,
		append: (node: ManagedSnapshotNode) => void,
		signal: AbortSignal
	) {
		await this.sessions.withSession(
			context.access,
			async session => {
				await this.downloadTiming('snapshot-verification', () =>
					this.verifySnapshot(context, session)
				);
				await this.downloadTiming('metadata-stream', () =>
					session.streamFiles(context.snapshotId, append)
				);
				await this.downloadTiming('snapshot-verification', () =>
					this.verifySnapshot(context, session)
				);
				await this.assertCurrentContext(context);
			},
			signal
		);
	}
	private async downloadTiming<T>(
		stage: 'snapshot-verification' | 'metadata-stream',
		work: () => Promise<T>
	) {
		const started = performance.now();
		try {
			return await work();
		} finally {
			try {
				planLogger('download-preparation').info(
					{ event: 'download_stage', stage, durationMs: Math.round(performance.now() - started) },
					'Managed download stage timing.'
				);
			} catch {
				/* Timing cannot change repository validation. */
			}
		}
	}
	private async withIndex<T>(
		context: RecoveryContext,
		consume: (index: ManagedSnapshotIndex) => Promise<T> | T,
		signal?: AbortSignal,
		validating?: () => void
	): Promise<T> {
		const key = this.indexKey(context);
		// Downloads, restores and recovery reads never wait for backups; recorded for the activity list.
		if (this.indexes.status(key) === 'missing') this.ownIndex(key, context.backupId, 'recovery');
		return this.indexes.use(
			key,
			(append, buildSignal) => this.populateIndex(context, append, buildSignal),
			async index => {
				validating?.();
				await this.assertCurrentContext(context);
				// Recheck repository availability, exact ID and ownership even on cache hits.
				await this.sessions.withSession(
					context.access,
					session =>
						this.downloadTiming('snapshot-verification', () =>
							this.verifySnapshot(context, session)
						),
					signal
				);
				await this.assertCurrentContext(context);
				return consume(index);
			},
			signal
		);
	}
	private *previewFiles(files: Iterable<SnapShotFile>, skipLinks = false) {
		let count = 0;
		for (const file of files) {
			if (skipLinks && file.type === 'symlink') continue;
			if (++count > SNAPSHOT_INDEX_LIMITS.compatibilityEntries) return;
			yield file;
		}
	}

	private validateConfig(config: RestoreConfig) {
		if (
			config.delete ||
			config.replicationId ||
			config.storageId ||
			config.fromStorage ||
			(config.overwrite !== undefined && config.overwrite !== 'never')
		) {
			throw new AppError(
				400,
				'Remote recovery is staging-only, without overwrite, deletion or alternate storage.'
			);
		}
		if (config.skipLinks !== undefined && typeof config.skipLinks !== 'boolean')
			throw new AppError(400, 'Invalid snapshot selection.');
		if (config.target !== undefined && config.target !== '') {
			const relative = normalizeLegacySnapshotPath(config.target, false);
			if (relative.includes(':'))
				throw new AppError(400, 'Staging subfolder must be a safe relative path.');
		}
		for (const paths of [config.includes || [], config.excludes || []]) {
			if (!Array.isArray(paths) || paths.length > 1024)
				throw new AppError(400, 'Invalid snapshot selection.');
			for (const file of paths) {
				if (typeof file !== 'string' || !file.startsWith('/'))
					throw new AppError(400, 'Select exact absolute snapshot paths.');
				managedSnapshotPath(file);
				if (/[*?[\]]/.test(file))
					throw new AppError(400, 'Wildcard selections are not supported for staged recovery.');
			}
		}
	}

	private select(index: ManagedSnapshotIndex, config: RestoreConfig): Selection {
		const includes = config.includes || [];
		const excludes = config.excludes || [];
		for (const selected of [...includes, ...excludes]) {
			if (!index.get(selected)) throw new AppError(404, 'Selected snapshot path was not found.');
		}
		const skipLinks = config.skipLinks === true;
		const full = !includes.length && !excludes.length;
		if (full) {
			index.assertExportEntries('full', true);
			if (!index.count) throw new AppError(400, 'No entries were selected for staged recovery.');
			const count = index.typeCounts().symlink || 0;
			const paths = index.pathsOfType('symlink', skipLinks ? MAX_SKIPPED_LINKS + 1 : LISTED_LINKS);
			if (skipLinks && count > MAX_SKIPPED_LINKS)
				throw new AppError(
					400,
					`At most ${MAX_SKIPPED_LINKS.toLocaleString('en-US')} symbolic links can be skipped. Include directories without them instead.`
				);
			// Each skipped link becomes one exact Restic --exclude; never a pattern.
			if (skipLinks && paths.some(file => /[*?[\]\\]/.test(file)))
				throw new AppError(
					400,
					'A symbolic link name contains pattern characters and cannot be skipped exactly. Include directories without it instead.'
				);
			return {
				files: index,
				includes: [],
				excludes: skipLinks ? paths : [],
				links: { paths: paths.slice(0, LISTED_LINKS), count, skipped: skipLinks ? count : 0 },
				full: true,
				stats: index.stats,
			};
		}
		const contains = (selection: string, file: string) =>
			selection === file || file.startsWith(`${selection}/`);
		const chosen = new Map<string, SnapShotFile>();
		const links = { paths: [] as string[], count: 0, skipped: 0 };
		let regularCount = 0;
		for (const file of index) {
			if (
				(!includes.length || includes.some(include => contains(include, file.path))) &&
				!excludes.some(exclude => contains(exclude, file.path))
			) {
				if (file.type === 'symlink') {
					links.count++;
					if (links.paths.length < LISTED_LINKS) links.paths.push(file.path);
					// A skipped link leaves its directory incomplete, so the directory's
					// other entries are included individually below.
					if (skipLinks) {
						links.skipped++;
						continue;
					}
				}
				chosen.set(file.path, file);
				if (file.type === 'file') regularCount++;
				if (regularCount > 1024 || chosen.size > 8192)
					throw new AppError(400, 'The granular selection is too large.');
			}
		}
		// Restore materializes ancestors of a selected leaf; count them as directories,
		// never as regular files and never include a partial parent as a recursive filter.
		for (const file of [...chosen.values()]) {
			let parent = path.posix.dirname(file.path);
			while (parent !== '/') {
				const directory = index.get(parent);
				if (directory?.type === 'dir') chosen.set(parent, directory);
				if (chosen.size > 8192) throw new AppError(400, 'The granular selection is too large.');
				parent = path.posix.dirname(parent);
			}
		}
		const selected = [...chosen.values()];
		// Do not create device nodes or symlink-mediated writes in server staging.
		if (
			selected.some(file => !['file', 'dir', 'symlink'].includes(file.type)) ||
			(process.platform === 'win32' && selected.some(file => file.type === 'symlink'))
		) {
			throw new AppError(
				400,
				'Staged recovery refuses special nodes or links unsupported by the destination.'
			);
		}
		for (const file of selected) assertManagedRestorePath(file.path);
		const regularFiles = selected.filter(file => file.type === 'file');
		if (!selected.length) throw new AppError(400, 'No entries were selected for staged recovery.');
		if (!full && (regularFiles.length > 1024 || selected.some(file => /[*?[\]]/.test(file.path)))) {
			throw new AppError(
				400,
				'The granular selection is too large or contains wildcard filenames.'
			);
		}
		const bytes = regularFiles.reduce((sum, file) => sum + file.size, 0);
		const incomplete = new Set<string>();
		for (const file of index) {
			if (chosen.has(file.path)) continue;
			let parent = path.posix.dirname(file.path);
			while (parent !== '/') {
				if (chosen.has(parent)) incomplete.add(parent);
				parent = path.posix.dirname(parent);
			}
		}
		const completeSubtrees = selected.filter(
			file => file.type === 'dir' && !incomplete.has(file.path)
		);
		const selectedIncludes = [...completeSubtrees, ...selected.filter(file => file.type !== 'dir')]
			.filter(
				file =>
					!completeSubtrees.some(parent => parent !== file && contains(parent.path, file.path))
			)
			.map(file => file.path);
		if (!full && !selectedIncludes.length)
			throw new AppError(
				400,
				'No safely restorable entries were selected. A non-empty directory cannot be restored as metadata only.'
			);
		if (!full && selectedIncludes.length > 1024)
			throw new AppError(400, 'The granular selection is too large.');
		return {
			files: selected,
			includes: full ? [] : selectedIncludes,
			excludes: [],
			links,
			full,
			stats: {
				total_files: regularFiles.length,
				files_restored: regularFiles.length,
				total_bytes: bytes,
				bytes_restored: bytes,
			},
		};
	}

	private workspacePath(id: string) {
		if (!/^[a-f0-9]{24}$/.test(id)) throw new AppError(400, 'Invalid staged restore ID.');
		return resolvePathWithin(this.stagingRoot, `restore-${id}`);
	}

	private async createWorkspace(id: string): Promise<string> {
		await fs.mkdir(this.stagingRoot, { recursive: true, mode: 0o700 });
		const root = await fs.lstat(this.stagingRoot);
		if (!root.isDirectory() || root.isSymbolicLink())
			throw new AppError(400, 'Internal staging root is unsafe.');
		await fs.chmod(this.stagingRoot, 0o700);
		const workspace = this.workspacePath(id);
		await fs.mkdir(workspace, { mode: 0o700 });
		return workspace;
	}

	private async assertWorkspace(id: string, workspace: string) {
		if (path.resolve(workspace) !== this.workspacePath(id))
			throw new AppError(400, 'Invalid restore workspace.');
		const root = await fs.lstat(this.stagingRoot);
		const stage = await fs.lstat(workspace);
		if (
			!root.isDirectory() ||
			root.isSymbolicLink() ||
			!stage.isDirectory() ||
			stage.isSymbolicLink() ||
			!isPathWithin(await fs.realpath(this.stagingRoot), await fs.realpath(workspace))
		) {
			throw new AppError(400, 'Internal staging workspace is unsafe.');
		}
	}

	private async removeWorkspace(id: string, workspace: string) {
		await this.assertWorkspace(id, workspace);
		await fs.rm(workspace, { recursive: true, force: true });
	}

	private async runRestore(
		id: string,
		workspace: string,
		target: string,
		context: RecoveryContext,
		selection: Selection,
		signal: AbortSignal,
		index: ManagedSnapshotIndex
	) {
		let stage = 'repository-read';
		// Skipped links are never written, so they need no link proof.
		const skippedLinks = selection.links.skipped > 0;
		const durableLinkProof =
			!skippedLinks &&
			(selection.files instanceof ManagedSnapshotIndex
				? !!index.typeCounts().symlink
				: selection.files.some(file => file.type === 'symlink'))
				? index.exportProof(this.exportBinding(context), 'full')
				: undefined;
		let linkProof: ManagedRestoreProof | undefined;
		try {
			await this.sessions.withSession(
				context.access,
				async session => {
					// Reverify immutable ID/tags before execution; never fall back to latest.
					await this.verifySnapshot(context, session);
					await this.assertCurrentContext(context);
					await this.assertWorkspace(id, workspace);
					const targetStat = await fs.lstat(target);
					if (
						!targetStat.isDirectory() ||
						targetStat.isSymbolicLink() ||
						!isPathWithin(await fs.realpath(workspace), await fs.realpath(target))
					)
						throw new AppError(400, 'Invalid staging destination.');
					stage = 'staged-restore';
					if (durableLinkProof)
						linkProof = await prepareManagedRestoreProof(index, session, durableLinkProof, signal);
					await this.assertWorkspace(id, workspace);
					const before = await fs.lstat(target);
					if (
						!before.isDirectory() ||
						before.isSymbolicLink() ||
						(await fs.readdir(target)).length ||
						!isPathWithin(await fs.realpath(workspace), await fs.realpath(target))
					)
						throw new AppError(400, 'Staging destination must remain empty and isolated.');
					return selection.excludes.length
						? session.restore(context.snapshotId, selection.includes, target, selection.excludes)
						: session.restore(context.snapshotId, selection.includes, target);
				},
				signal
			);
			if (signal.aborted) throw new ManagedRepositoryAccessError('cancelled');
			stage = 'staged-file-validation';
			// Restic 0.19.1 files_restored counts directory nodes too. Measure the
			// selected regular files actually written, not that mixed node count.
			const measured = await validateRestoredFiles(
				selection.files,
				target,
				signal,
				linkProof,
				skippedLinks
			);
			if (signal.aborted) throw new ManagedRepositoryAccessError('cancelled');
			stage = 'result-persistence';
			const stats = {
				...selection.stats,
				files_restored: measured.files,
				bytes_restored: measured.bytes,
			};
			await fs.writeFile(
				path.join(workspace, 'stats.json'),
				JSON.stringify({
					planId: context.planId,
					backupId: context.backupId,
					restoreId: id,
					stats,
					restoredPathsTruncated:
						(selection.files instanceof ManagedSnapshotIndex
							? selection.files.count
							: selection.files.length) > SNAPSHOT_INDEX_LIMITS.compatibilityEntries,
					restoredPaths: Array.from(this.previewFiles(selection.files, skippedLinks), file => ({
						path: file.path,
						size: file.size,
						isDirectory: file.isDirectory,
						action: 'restored',
					})),
				}),
				{ flag: 'wx', mode: 0o600 }
			);
			await this.restores.update(id, { status: 'completed', inProgress: false, taskStats: stats });
		} catch (error) {
			const code = signal.aborted
				? 'cancelled'
				: error instanceof ManagedRepositoryAccessError
					? error.code
					: 'staged-restore-failed';
			planLogger('restore', context.planId, context.backupId).warn(
				{ event: 'remote_staged_restore_failed', restoreId: id, stage, code },
				'Remote staged restore failed.'
			);
			try {
				await this.removeWorkspace(id, workspace);
			} catch {
				planLogger('restore', context.planId, context.backupId).warn(
					{ event: 'remote_staged_restore_cleanup_failed', restoreId: id, code: 'cleanup-failed' },
					'Staging cleanup failed.'
				);
			}
			await this.restores.update(id, {
				status: signal.aborted ? 'cancelled' : 'failed',
				inProgress: false,
				errorMsg: `Internal staged restore failed (${code}).`,
			});
		} finally {
			(linkProof as ManagedRestoreProof | undefined)?.close();
		}
	}
}
