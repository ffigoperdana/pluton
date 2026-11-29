import { sql } from 'drizzle-orm';
import { BaseSnapshotManager } from '../managers/BaseSnapshotManager';
import { BackupStore } from '../stores/BackupStore';
import { StorageStore } from '../stores/StorageStore';
import { RestoreStore } from '../stores/RestoreStore';
import { PlanStore } from '../stores/PlanStore';
import {
	SnapshotStrategy,
	RemoteStrategy as RemoteSnapshotStrategy,
	LocalStrategy as LocalSnapshotStrategy,
} from '../strategies/snapshot';
import {
	BackupStrategy,
	RemoteStrategy as RemoteBackupStrategy,
	LocalStrategy as LocalBackupStrategy,
} from '../strategies/backup';
import { BaseBackupManager } from '../managers';
import { jobQueue } from '../jobs/JobQueue';
import { SnapShotFile } from '../types/restic';
import { Backup } from '../db/schema/backups';
import { BackupMirror } from '../types/backups';
import { PlanStats } from '../types/plans';
import { AppError, NotFoundError } from '../utils/AppError';
import { managedExportMode, type ManagedExportMode } from '../utils/restic/ManagedExportPolicy';
import { RemoteBackupService } from './RemoteBackupService';
import { RemoteRepositoryRecoveryService } from './RemoteRepositoryRecoveryService';
import type { ManagedReplicationService } from './ManagedReplicationService';
import type { RecoveryTestStore } from '../stores/RecoveryTestStore';
import { managedSnapshotPath } from '../utils/managedSnapshotPath';
import type { AttachmentCatalogQuery, AttachmentCatalogService } from './AttachmentCatalogService';
import type { MinioObjectQuery, MinioObjectService } from './MinioObjectService';

/**
 * A whole managed snapshot downloads as one archive through the Pluton server and
 * the browser. Above this logical size that is not a practical recovery path, so
 * it is refused before any repository read; Browse still downloads folders and files.
 */
export const MANAGED_FULL_DOWNLOAD_MAX_BYTES = 200 * 1024 ** 3;

export function assertFullDownloadSize(backup: Pick<Backup, 'completionStats'>) {
	const bytes = backup.completionStats?.total_bytes_processed;
	if (typeof bytes === 'number' && Number.isFinite(bytes) && bytes > MANAGED_FULL_DOWNLOAD_MAX_BYTES)
		throw new AppError(
			413,
			`This snapshot holds ${(bytes / 1024 ** 3).toFixed(1)} GiB, more than the 200 GiB that can be downloaded as one archive. Download folders or files from Browse instead.`
		);
}

export class BackupService {
	constructor(
		protected localSnapshotAgent: BaseSnapshotManager,
		protected localPlanAgent: BaseBackupManager,
		protected planStore: PlanStore,
		protected backupStore: BackupStore,
		protected restoreStore: RestoreStore,
		protected storageStore: StorageStore,
		private readonly remoteBackupService?: RemoteBackupService,
		private readonly remoteRecovery?: RemoteRepositoryRecoveryService,
		private readonly managedReplications?: ManagedReplicationService,
		private readonly recoveryTests?: RecoveryTestStore,
		private readonly attachmentCatalogs?: AttachmentCatalogService,
		private readonly minioObjects?: MinioObjectService
	) {}
	async downloadSnapshotItem(...args: Parameters<RemoteRepositoryRecoveryService['downloadItem']>) {
		if (!this.remoteRecovery)
			throw new AppError(501, 'Selected snapshot downloads are unavailable.');
		return this.remoteRecovery.downloadItem(...args);
	}
	async attachmentCatalogPage(backupId: string, query: AttachmentCatalogQuery) {
		if (!this.attachmentCatalogs) throw new AppError(501, 'Attachment catalogs are unavailable.');
		return this.attachmentCatalogs.page(backupId, query);
	}
	/** Streams one attachment of a ready catalog under its original name. */
	async downloadAttachment(
		backupId: string,
		attachmentId: number,
		...rest: Parameters<RemoteRepositoryRecoveryService['downloadItem']> extends [
			string,
			string,
			...infer Tail,
		]
			? Tail
			: never
	) {
		if (!this.attachmentCatalogs || !this.remoteRecovery)
			throw new AppError(501, 'Attachment catalogs are unavailable.');
		const { itemPath, names } = await this.attachmentCatalogs.attachmentDownload(backupId, attachmentId);
		const [output, signal, headers, headOnly] = rest;
		return this.remoteRecovery.downloadItem(
			backupId,
			itemPath,
			output,
			signal,
			value => headers({ ...value, fileName: names.ascii, utf8FileName: names.utf8 }),
			headOnly
		);
	}
	/** MinIO data folders found in a Managed Agent snapshot (docs/MINIO_OBJECT_BROWSE.md). */
	async minioDataDirectories(
		backupId: string,
		retry = false,
		signal?: AbortSignal,
		runNow = false
	) {
		if (!this.minioObjects) throw new AppError(501, 'MinIO object browsing is unavailable.');
		return this.minioObjects.dataDirectories(backupId, retry, signal, runNow);
	}
	async minioObjectPage(backupId: string, query: MinioObjectQuery) {
		if (!this.minioObjects) throw new AppError(501, 'MinIO object browsing is unavailable.');
		return this.minioObjects.page(backupId, query);
	}
	/** Stops the bucket list being built for this source (docs/MINIO_OBJECT_BROWSE.md). */
	async cancelMinioObjects(backupId: string, query: Pick<MinioObjectQuery, 'dataDir' | 'bucket'>) {
		if (!this.minioObjects) throw new AppError(501, 'MinIO object browsing is unavailable.');
		return this.minioObjects.cancel(backupId, query);
	}
	/** Streams one verified MinIO object version as its original file. */
	async downloadMinioObject(...args: Parameters<MinioObjectService['download']>) {
		if (!this.minioObjects) throw new AppError(501, 'MinIO object browsing is unavailable.');
		return this.minioObjects.download(...args);
	}
	async snapshotDetails(backupId: string) {
		const backup = await this.backupStore.getById(backupId);
		if (!backup) throw new NotFoundError('Backup not found.');
		const plan = backup.planId ? await this.planStore.getById(backup.planId) : null;
		const storage = backup.storageId ? await this.storageStore.getById(backup.storageId) : null;
		const stats = backup.completionStats;
		const measured = (key: string) => {
			const value = stats?.[key as keyof typeof stats];
			return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
		};
		const snapshotId = /^[a-f0-9]{64}$/.test(stats?.snapshot_id || '') ? stats!.snapshot_id : null;
		const artifact = (value: unknown) => {
			if (!value || typeof value !== 'object') return null;
			const a = value as Record<string, unknown>;
			if (
				typeof a.path !== 'string' ||
				!a.path.startsWith('/pluton/database/') ||
				typeof a.bytes !== 'number' ||
				!Number.isSafeInteger(a.bytes) ||
				a.bytes < 0 ||
				typeof a.sha256 !== 'string' ||
				!/^[a-f0-9]{64}$/.test(a.sha256)
			)
				return null;
			try {
				managedSnapshotPath(a.path);
			} catch {
				return null;
			}
			return {
				reference: typeof a.databaseId === 'string' ? a.databaseId : null,
				engine: ['mysql', 'mariadb', 'postgresql'].includes(String(a.engine)) ? a.engine : null,
				database: typeof a.database === 'string' ? a.database : null,
				path: a.path,
				bytes: a.bytes,
				sha256: a.sha256,
				status: 'recorded-completed',
			};
		};
		const artifacts =
			snapshotId && backup.status === 'completed'
				? (stats?.lifecycle?.databases || [stats?.lifecycle?.database])
						.slice(0, 8)
						.map(artifact)
						.filter(Boolean)
				: [];
		return {
			backupId: backup.id,
			planId: backup.planId,
			planName: plan?.title || null,
			status: backup.status,
			snapshotId,
			started: backup.started,
			completed: backup.ended,
			durationSeconds: measured('total_duration'),
			timeZone: plan?.settings?.interval?.timeZone || 'UTC',
			storage: storage ? { id: storage.id, name: storage.name, type: storage.type } : null,
			source: { id: backup.sourceId, type: backup.sourceType },
			statistics: {
				totalFiles: measured('total_files_processed'),
				logicalBytes: measured('total_bytes_processed'),
				newFiles: measured('files_new'),
				modifiedFiles: measured('files_changed'),
				unchangedFiles: measured('files_unmodified'),
				totalDirectories:
					stats &&
					['dirs_new', 'dirs_changed', 'dirs_unmodified'].every(key => measured(key) !== null)
						? ['dirs_new', 'dirs_changed', 'dirs_unmodified'].reduce(
								(n, key) => n + measured(key)!,
								0
							)
						: null,
				deletedFiles: null,
				addedRepositoryBytes: measured('data_added'),
				packedRepositoryBytes: measured('data_added_packed'),
			},
			databases: artifacts,
			attachmentCatalog:
				snapshotId && backup.status === 'completed' && plan?.settings?.attachmentCatalog
					? { adapter: plan.settings.attachmentCatalog.adapter }
					: null,
			recovery:
				snapshotId && backup.planId && this.recoveryTests
					? await this.recoveryTests.latestForSnapshot(backup.planId, backup.id, snapshotId)
					: null,
			replication: (backup.mirrors || []).slice(0, 32).map(m => ({
				id: m.replicationId,
				storageName: m.storageName,
				status: m.status,
				snapshotId: m.snapshotId || null,
				verifiedAt: m.verifiedAt || null,
			})),
			warnings: (stats?.lifecycle?.warnings || [])
				.slice(0, 16)
				.map(w => ({ stage: w.stage, code: w.code })),
			comparisonAvailable:
				backup.method === 'backup' &&
				RemoteBackupService.isRemoteFilesystemPlan(backup) &&
				backup.status === 'completed' &&
				!!snapshotId,
			// The snapshot index decides whether it holds a MinIO data folder; Browse asks.
			minioObjects:
				!!this.minioObjects &&
				backup.method === 'backup' &&
				RemoteBackupService.isRemoteFilesystemPlan(backup) &&
				backup.status === 'completed' &&
				!!snapshotId,
		};
	}
	async snapshotComparison(
		backupId: string,
		action: 'start' | 'status' | 'cancel' | 'page',
		query: import('../utils/restic/SnapshotComparison').ComparisonQuery = {},
		retry = false,
		signal?: AbortSignal,
		runNow = false
	) {
		const backup = await this.backupStore.getById(backupId);
		if (!backup) throw new NotFoundError('Backup not found.');
		if (
			!this.remoteRecovery ||
			backup.method !== 'backup' ||
			!RemoteBackupService.isRemoteFilesystemPlan(backup)
		)
			return {
				state: 'unavailable' as const,
				reason: 'Verified comparison is unavailable for this repository adapter.',
			};
		return this.remoteRecovery.comparison(backupId, action, query, retry, signal, runNow);
	}

	getSnapshotStrategy(deviceId: string, method?: string): SnapshotStrategy {
		const isRemote = deviceId !== 'main';
		return isRemote
			? new RemoteSnapshotStrategy(deviceId)
			: new LocalSnapshotStrategy(this.localSnapshotAgent);
	}

	getBackupStrategy(deviceId: string): BackupStrategy {
		const isRemote = deviceId !== 'main';
		return isRemote
			? new RemoteBackupStrategy(deviceId)
			: new LocalBackupStrategy(this.localPlanAgent);
	}

	async deleteBackup(backupId: string, removeSnapshot: boolean = false) {
		const release = this.planStore.beginSourceRemoval({ backupId });
		try {
			return await this.removeBackup(backupId, removeSnapshot);
		} finally {
			release();
		}
	}

	private async removeBackup(backupId: string, removeSnapshot: boolean) {
		const backup = await this.backupStore.getById(backupId);
		if (!backup) {
			throw new NotFoundError('Backup not found');
		}
		this.planStore.assertNoRetainedDatabaseRestores({ backupId });
		if (backup.inProgress || (await this.restoreStore.isRestoreRunning(backupId)))
			throw new AppError(
				409,
				'Wait for active backup and restore operations before removing this backup.'
			);
		if (RemoteBackupService.isRemoteFilesystemPlan(backup)) {
			// Remote snapshot deletion is a future forget capability. Never drop the
			// record of a recorded snapshot while its repository data stays behind.
			// Only a failed run that recorded no snapshot may clear its history row,
			// and the remote repository is never changed here.
			if (!this.remoteBackupService) throw new AppError(501, 'REMOTE_CAPABILITY_NOT_IMPLEMENTED');
			await this.remoteBackupService.assertFailedHistoryRemovable(backup);
			await this.planStore.deleteBackupIfUnreferenced(backup.id);
			return {
				success: true,
				result: 'Failed backup history removed. The remote repository was not changed.',
			};
		}

		const strategy = this.getSnapshotStrategy(backup.sourceId, backup.method);
		const storageName = await this.getStorageName(backup.storageId as string);
		const removeResult = await strategy.removeSnapshot(backup.planId as string, backupId, {
			storageName,
			storagePath: backup.storagePath || '',
			encryption: backup.encryption ?? true,
			mirrors: backup.mirrors || [],
		});

		// Only a verified absent snapshot is idempotent. Keep metadata on lookup/forget failure.
		if (!removeResult.success)
			throw new AppError(
				500,
				'Snapshot removal could not be verified. Backup history was retained.'
			);

		if (removeResult.stats) {
			const primaryStats = removeResult.stats.primary;
			const mirrorStats = removeResult.stats.mirrors;
			const currentMirrors = (backup.mirrors || []) as BackupMirror[];
			const planStatsUpdate: PlanStats = {
				size: primaryStats?.total_size || 0,
				snapshots: primaryStats?.snapshots || [],
			};
			if (mirrorStats && Object.keys(mirrorStats).length > 0) {
				planStatsUpdate.mirrors = Object.entries(mirrorStats).map(([replicationId, stats]) => {
					const mirror = currentMirrors.find(m => m.replicationId === replicationId);
					return {
						replicationId: mirror?.replicationId || replicationId,
						storageId: mirror?.storageId || '',
						storagePath: mirror?.storagePath || '',
						size: stats.total_size,
						snapshots: stats.snapshots,
					};
				});
			}
			await this.planStore.update(backup.planId as string, {
				stats: planStatsUpdate,
			});
		}

		await this.planStore.deleteBackupIfUnreferenced(backup.id);

		return removeResult;
	}

	async getBackupDownload(
		backupId: string,
		preparationId?: string,
		exportMode: ManagedExportMode = 'full'
	): Promise<any> {
		const mode = managedExportMode(exportMode);
		const backup = await this.backupStore.getById(backupId);
		if (!backup) {
			throw new Error('Backup not found');
		}
		if (backup.method === 'backup' && RemoteBackupService.isRemoteFilesystemPlan(backup)) {
			if (!this.remoteRecovery) throw new AppError(501, 'REMOTE_CAPABILITY_NOT_IMPLEMENTED');
			assertFullDownloadSize(backup);
			return this.remoteRecovery.download(backupId, preparationId, mode);
		}
		if (mode !== 'full')
			throw new AppError(400, 'Export modes apply only to managed remote snapshots.');
		const backupDevice = backup.sourceId ? backup.sourceId : 'main';
		const strategy = this.getSnapshotStrategy(backupDevice, backup.method);
		const downloadResult = await strategy.getSnapshotDownload(backup.planId as string, backupId);
		if (!downloadResult.success) {
			throw new Error(
				typeof downloadResult.result === 'string'
					? downloadResult.result
					: 'Failed to get Backup Download'
			);
		}
		return downloadResult.result;
	}

	async generateBackupDownload(
		backupId: string,
		replicationId?: string,
		signal?: AbortSignal,
		hasBody = false,
		exportMode: ManagedExportMode = 'full'
	): Promise<any> {
		const mode = managedExportMode(exportMode);
		const backup = await this.backupStore.getById(backupId);
		if (!backup) {
			throw new Error('Backup not found');
		}
		if (backup.method === 'backup' && RemoteBackupService.isRemoteFilesystemPlan(backup)) {
			if (!this.remoteRecovery) throw new AppError(501, 'REMOTE_CAPABILITY_NOT_IMPLEMENTED');
			if (hasBody)
				throw new AppError(400, 'Remote downloads support only the complete exact snapshot.');
			assertFullDownloadSize(backup);
			return this.remoteRecovery.prepareDownload(backupId, replicationId, signal, mode);
		}
		if (mode !== 'full')
			throw new AppError(400, 'Export modes apply only to managed remote snapshots.');
		// If replicationId is provided, download from mirror storage
		let effectiveStorageId = backup.storageId as string;
		let effectiveStoragePath = backup.storagePath as string;
		if (replicationId) {
			const mirrors = (backup.mirrors || []) as BackupMirror[];
			const mirror = mirrors.find(m => m.replicationId === replicationId);
			if (mirror) {
				effectiveStorageId = mirror.storageId;
				effectiveStoragePath = mirror.storagePath;
			}
		}
		const backupDevice = backup.sourceId ? backup.sourceId : 'main';
		const strategy = this.getSnapshotStrategy(backupDevice, backup.method);
		const storageName = await this.getStorageName(effectiveStorageId);
		const downloadResult = await strategy.downloadSnapshot(backup.planId as string, backupId, '', {
			storageName,
			storagePath: effectiveStoragePath,
			encryption: backup.encryption || true,
		});
		if (!downloadResult.success) {
			throw new Error(downloadResult.result || 'Failed to generate Download Link');
		}
		return downloadResult.result;
	}

	async downloadPreparation(
		backupId: string,
		id: string,
		cancel = false,
		mode: ManagedExportMode = 'full'
	) {
		if (!this.remoteRecovery) throw new AppError(501, 'REMOTE_CAPABILITY_NOT_IMPLEMENTED');
		return this.remoteRecovery.downloadPreparation(backupId, id, cancel, mode);
	}
	async getExportManifest(backupId: string, id: string, mode: ManagedExportMode = 'full') {
		if (!this.remoteRecovery) throw new AppError(501, 'REMOTE_CAPABILITY_NOT_IMPLEMENTED');
		return this.remoteRecovery.downloadManifest(backupId, id, mode);
	}

	async cancelBackupDownload(planId: string, backupId: string): Promise<any> {
		const backup = await this.backupStore.getById(backupId);
		if (!backup) {
			throw new Error('Backup not found');
		}
		const backupDevice = backup.sourceId ? backup.sourceId : 'main';
		const strategy = this.getSnapshotStrategy(backupDevice, backup.method);
		const downloadResult = await strategy.cancelSnapshotDownload(planId, backupId);
		if (!downloadResult.success) {
			throw new Error(downloadResult.result || 'Failed to cancel Download');
		}
		await this.backupStore.update(backup.id, {
			download: null,
		});
		return downloadResult.result;
	}

	async cancelBackup(planId: string, backupId: string) {
		const backup = await this.backupStore.getById(backupId);
		if (!backup) {
			throw new Error('Backup not found');
		}
		const backupDevice = backup.sourceId ? backup.sourceId : 'main';
		if (RemoteBackupService.isRemoteFilesystemPlan(backup) && this.remoteBackupService) {
			return this.remoteBackupService.cancelBackup(planId, backupId);
		}
		const strategy = this.getBackupStrategy(backupDevice);
		const cancelResult = strategy.cancelBackup
			? await strategy.cancelBackup(planId, backupId)
			: { success: false, result: '' };

		if (!cancelResult.success) {
			throw new Error(cancelResult.result || 'Failed to cancel backup');
		}

		// Remove the job from the queue, if its a local backup
		if (backupDevice === 'main') {
			jobQueue.remove('Backup', planId);
			jobQueue.remove('RescueBackup', planId); // for Server Rescue jobs
		}

		await this.backupStore.update(backup.id, {
			status: 'cancelled',
			inProgress: false,
			ended: sql`(unixepoch())` as any,
		});

		return cancelResult;
	}

	async getBackupProgress(backupId: string): Promise<any> {
		const backup = await this.backupStore.getById(backupId);
		if (!backup) {
			throw new Error('Backup not found');
		}
		const backupDevice = backup.sourceId ? backup.sourceId : 'main';
		if (RemoteBackupService.isRemoteFilesystemPlan(backup) && this.remoteBackupService) {
			return this.remoteBackupService.getBackupProgress(backupId);
		}
		const strategy = this.getBackupStrategy(backupDevice);
		const progressResult = strategy.getBackupProgress
			? await strategy.getBackupProgress(backup.planId as string, backupId)
			: { success: false, result: '' };
		if (!progressResult.success) {
			throw new Error(progressResult.result || 'Failed to get Backup Progress');
		}
		return progressResult.result;
	}
	async getSnapshotPage(
		backupId: string,
		query: import('../utils/restic/ManagedSnapshotIndex').SnapshotPageQuery,
		signal?: AbortSignal
	) {
		const backup = await this.backupStore.getById(backupId);
		if (!backup) throw new NotFoundError('Backup not found.');
		if (backup.method !== 'backup' || !RemoteBackupService.isRemoteFilesystemPlan(backup))
			throw new AppError(400, 'Paginated browsing requires a managed remote filesystem snapshot.');
		if (!this.remoteRecovery) throw new AppError(501, 'REMOTE_CAPABILITY_NOT_IMPLEMENTED');
		return this.remoteRecovery.browsePage(backupId, query, signal);
	}
	async getSnapshotFiles(backupId: string, replicationId?: string): Promise<SnapShotFile[]> {
		const backup = await this.backupStore.getById(backupId);
		if (!backup) {
			throw new Error('Backup not found');
		}
		if (backup.method === 'backup' && RemoteBackupService.isRemoteFilesystemPlan(backup)) {
			if (!this.remoteRecovery) throw new AppError(501, 'REMOTE_CAPABILITY_NOT_IMPLEMENTED');
			return this.remoteRecovery.browse(backupId, replicationId);
		}
		const backupDevice = backup.sourceId ? backup.sourceId : 'main';
		const backupMethod = backup.method;

		// If replicationId is provided, browse from mirror storage
		let effectiveStorageId = backup.storageId as string;
		let effectiveStoragePath = backup.storagePath as string;
		if (replicationId) {
			//if replicationId is passed, its a replication storage ID, so find the storage path and name from the backup's mirrors
			if (backup.mirrors && backup.mirrors.length > 0) {
				const planReplicationStorage = backup.mirrors.find(s => s.replicationId === replicationId);
				if (!planReplicationStorage) {
					throw new NotFoundError('Replication Storage not found in Plan settings');
				}
			}
			const mirrors = (backup.mirrors || []) as BackupMirror[];
			const mirror = mirrors.find(m => m.replicationId === replicationId);
			if (mirror) {
				effectiveStorageId = mirror.storageId;
				effectiveStoragePath = mirror.storagePath;
			}
		}
		const storageName = await this.getStorageName(effectiveStorageId);
		const strategy = this.getSnapshotStrategy(backupDevice, backupMethod);
		const browseRes = await strategy.getSnapshotFiles(backup.planId as string, backup.id, {
			storagePath: effectiveStoragePath || '',
			storageName: storageName,
			encryption: backup.encryption || false,
			skipCache: !!replicationId,
		});
		if (!browseRes.success || !browseRes.result || typeof browseRes.result === 'string') {
			throw new AppError(
				500,
				typeof browseRes.result === 'string' ? browseRes.result : 'Browse snapshot failed'
			);
		}
		return browseRes.result;
	}

	async updateBackup(backupId: string, data: Partial<Backup>): Promise<any> {
		const backup = await this.backupStore.getById(backupId);
		if (!backup) {
			throw new Error('Backup not found');
		}
		const title = data.title?.trim() || '';
		const description = data.description?.trim() || '';
		const updatedBackup = await this.backupStore.update(backupId, { title, description });
		return updatedBackup;
	}

	async retryFailedReplications(backupId: string, replicationId?: string): Promise<string> {
		const backup = await this.backupStore.getById(backupId);
		if (!backup) {
			throw new Error('Backup not found');
		}
		if (RemoteBackupService.isRemoteFilesystemPlan(backup)) {
			if (!this.managedReplications)
				throw new AppError(503, 'Managed replication executor is unavailable.');
			await this.managedReplications.retryFailed(backupId, replicationId);
			return 'Managed replica retry queued; primary backup result is unchanged.';
		}

		const currentMirrors = (backup.mirrors || []) as BackupMirror[];
		const failedMirrors = currentMirrors.filter(m => m.status === 'failed');
		if (failedMirrors.length === 0) {
			throw new Error('No failed replications to retry');
		}

		// Reset failed mirrors to 'pending'
		const updatedMirrors = replicationId
			? currentMirrors.map(m =>
					m.replicationId === replicationId
						? { ...m, status: 'pending' as const, error: undefined }
						: m
				)
			: currentMirrors.map(m =>
					m.status === 'failed' ? { ...m, status: 'pending' as const, error: undefined } : m
				);
		await this.backupStore.update(backupId, { mirrors: updatedMirrors } as any);

		// Queue a replication retry job
		const failedReplicationIds = updatedMirrors
			.filter(m => m.status === 'pending')
			.map(m => m.replicationId);
		const backupDevice = backup.sourceId ? backup.sourceId : 'main';
		const strategy = this.getSnapshotStrategy(backupDevice);

		const retryResult = await strategy.retryFailedReplication(
			backup.planId as string,
			backupId,
			failedReplicationIds
		);

		if (!retryResult.success) {
			throw new Error(retryResult.result || 'Failed to retry failed replications');
		}

		return retryResult.result;
	}

	async getStorageName(storageId: string): Promise<string> {
		let storageName = '';
		if (storageId !== 'local') {
			try {
				const storage = await this.storageStore.getById(storageId);
				if (storage?.name) {
					storageName = storage.name;
				}
			} catch (error: any) {
				return storageName;
			}
		} else {
			storageName = 'local';
		}

		return storageName;
	}
}
