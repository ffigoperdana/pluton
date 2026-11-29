import { Request, Response } from 'express';
import { BackupController } from '../../src/controllers/BackupController';
import { BackupService } from '../../src/services/BackupServices';
import { SnapshotIndexError } from '../../src/utils/restic/ManagedSnapshotIndex';
import { BackupPriorityError } from '../../src/services/BackupPriorityGuard';

jest.mock('../../src/services/BackupServices');

describe('BackupController', () => {
	let backupController: BackupController;
	let mockBackupService: jest.Mocked<BackupService>;
	let mockRequest: Partial<Request>;
	let mockResponse: Partial<Response>;
	let mockJson: jest.Mock;
	let mockStatus: jest.Mock;
	let mockSetHeader: jest.Mock;
	let mockPipe: jest.Mock;

	beforeEach(() => {
		jest.clearAllMocks();

		mockBackupService = new BackupService(
			null as any,
			null as any,
			null as any,
			null as any,
			null as any,
			null as any
		) as jest.Mocked<BackupService>;

		mockJson = jest.fn().mockReturnThis();
		mockStatus = jest.fn().mockReturnValue({ json: mockJson });
		mockSetHeader = jest.fn();
		mockPipe = jest.fn();

		mockResponse = {
			json: mockJson,
			status: mockStatus,
			setHeader: mockSetHeader,
		};

		mockRequest = {
			params: {},
			query: {},
		};

		backupController = new BackupController(mockBackupService);
	});

	describe('bounded managed directory pages', () => {
		it('passes literal POSIX punctuation to the service without decoding it again', async () => {
			mockRequest.params = { id: 'backup-01' };
			mockRequest.query = { path: '/srv/100%complete/%2e%2e:文件' };
			mockBackupService.getSnapshotPage.mockResolvedValue({
				status: 'indexing',
				retryAfterMs: 1000,
			});
			await backupController.getSnapshotPage(mockRequest as Request, mockResponse as Response);
			expect(mockBackupService.getSnapshotPage).toHaveBeenCalledWith(
				'backup-01',
				{ path: mockRequest.query.path },
				expect.any(AbortSignal)
			);
			expect(mockStatus).toHaveBeenCalledWith(202);
		});
		it('passes only bounded directory and explicit retry selectors to the authorized service', async () => {
			mockRequest.params = { id: 'backup-01' };
			mockRequest.query = {
				path: '/srv/example-app',
				directoriesOnly: 'true',
				retry: 'true',
				offset: '200',
				limit: '200',
			};
			mockBackupService.getSnapshotPage.mockResolvedValue({
				status: 'indexing',
				retryAfterMs: 1000,
			});
			await backupController.getSnapshotPage(mockRequest as Request, mockResponse as Response);
			expect(mockBackupService.getSnapshotPage).toHaveBeenCalledWith(
				'backup-01',
				{ path: '/srv/example-app', directoriesOnly: true, retry: true, offset: 200, limit: 200 },
				expect.any(AbortSignal)
			);
			expect(mockStatus).toHaveBeenCalledWith(202);
		});
		it('sends Retry-After from the slowed indexing poll interval', async () => {
			mockRequest.params = { id: 'backup-01' };
			mockRequest.query = {};
			mockBackupService.getSnapshotPage.mockResolvedValue({
				status: 'indexing',
				retryAfterMs: 5000,
			});
			await backupController.getSnapshotPage(mockRequest as Request, mockResponse as Response);
			expect(mockResponse.setHeader).toHaveBeenCalledWith('Retry-After', '5');
			expect(mockStatus).toHaveBeenCalledWith(202);
		});
		it.each([
			{ directoriesOnly: 'yes' },
			{ retry: '1' },
			{ limit: '501' },
			{ path: '/srv/../escape' },
			{ repository: 'other' },
		])('rejects unsafe page input %j', async query => {
			mockRequest.params = { id: 'backup-01' };
			mockRequest.query = query;
			await backupController.getSnapshotPage(mockRequest as Request, mockResponse as Response);
			expect(mockStatus).toHaveBeenCalledWith(400);
			expect(mockBackupService.getSnapshotPage).not.toHaveBeenCalled();
		});
		it.each([
			['build-busy', 429],
			['disk-capacity', 507],
			['entry-count', 413],
			['database-size', 413],
			['cleanup-failed', 503],
		] as const)('exposes the safe %s category with the correct status', async (reason, status) => {
			mockRequest.params = { id: 'backup-01' };
			mockBackupService.getSnapshotPage.mockRejectedValue(
				new SnapshotIndexError(
					status === 503 ? 'index-unavailable' : 'index-resource-limit',
					reason
				)
			);
			await backupController.getSnapshotPage(mockRequest as Request, mockResponse as Response);
			expect(mockStatus).toHaveBeenCalledWith(status);
			expect(mockJson).toHaveBeenCalledWith(expect.objectContaining({ success: false, reason }));
			if (status === 429) expect(mockSetHeader).toHaveBeenCalledWith('Retry-After', '2');
		});
	});
	describe('MinIO object list', () => {
		const source = { dataDir: '/srv/example-app/minio', bucket: 'example-bucket' };
		it('cancels the list of one bucket source', async () => {
			mockRequest.params = { id: 'backup-01' };
			mockRequest.query = { ...source };
			mockBackupService.cancelMinioObjects.mockResolvedValue({ cancelled: true });
			await backupController.cancelMinioObjects(mockRequest as Request, mockResponse as Response);
			expect(mockBackupService.cancelMinioObjects).toHaveBeenCalledWith('backup-01', source);
			expect(mockStatus).toHaveBeenCalledWith(200);
			expect(mockJson).toHaveBeenCalledWith({ success: true, result: { cancelled: true } });
		});
		it.each([
			{ ...source, bucket: '../etc' },
			{ ...source, dataDir: 'relative' },
			{ ...source, retry: 'true' },
			{ bucket: 'example-bucket' },
		])('refuses a cancellation for %j', async query => {
			mockRequest.params = { id: 'backup-01' };
			mockRequest.query = query;
			await backupController.cancelMinioObjects(mockRequest as Request, mockResponse as Response);
			expect(mockStatus).toHaveBeenCalledWith(400);
			expect(mockBackupService.cancelMinioObjects).not.toHaveBeenCalled();
		});
		it('accepts offsets past the folders of a level, up to twice the version bound', async () => {
			mockRequest.params = { id: 'backup-01' };
			mockBackupService.minioObjectPage.mockResolvedValue({ status: 'indexing' } as any);
			mockRequest.query = { ...source, offset: '4000000' };
			await backupController.getMinioObjects(mockRequest as Request, mockResponse as Response);
			expect(mockBackupService.minioObjectPage).toHaveBeenCalledWith(
				'backup-01',
				expect.objectContaining({ offset: 4_000_000 })
			);
			mockRequest.query = { ...source, offset: '4000001' };
			await backupController.getMinioObjects(mockRequest as Request, mockResponse as Response);
			expect(mockStatus).toHaveBeenLastCalledWith(400);
		});
	});
	describe('backups come first (docs/BACKUP_PRIORITY.md)', () => {
		const source = { dataDir: '/srv/example-app/minio', bucket: 'example-bucket' };
		it('passes Run now to Browse pages, object lists and attachment catalogs', async () => {
			mockRequest.params = { id: 'backup-01' };
			mockBackupService.getSnapshotPage.mockResolvedValue({
				status: 'indexing',
				retryAfterMs: 5000,
			} as any);
			mockRequest.query = { runNow: 'true' };
			await backupController.getSnapshotPage(mockRequest as Request, mockResponse as Response);
			expect(mockBackupService.getSnapshotPage).toHaveBeenCalledWith(
				'backup-01',
				{ runNow: true },
				expect.anything()
			);
			mockBackupService.minioObjectPage.mockResolvedValue({ status: 'indexing' } as any);
			mockRequest.query = { ...source, runNow: 'true' };
			await backupController.getMinioObjects(mockRequest as Request, mockResponse as Response);
			expect(mockBackupService.minioObjectPage).toHaveBeenCalledWith(
				'backup-01',
				expect.objectContaining({ runNow: true })
			);
			mockBackupService.attachmentCatalogPage.mockResolvedValue({ status: 'indexing' } as any);
			mockRequest.query = { runNow: 'false' };
			await backupController.getAttachmentCatalog(mockRequest as Request, mockResponse as Response);
			expect(mockBackupService.attachmentCatalogPage).toHaveBeenCalledWith('backup-01', {
				runNow: false,
			});
		});
		it.each(['yes', '1', ''])('refuses runNow=%j', async value => {
			mockRequest.params = { id: 'backup-01' };
			mockRequest.query = { runNow: value };
			await backupController.getSnapshotPage(mockRequest as Request, mockResponse as Response);
			expect(mockStatus).toHaveBeenLastCalledWith(400);
			mockRequest.query = { ...source, runNow: value };
			await backupController.getMinioObjects(mockRequest as Request, mockResponse as Response);
			expect(mockStatus).toHaveBeenLastCalledWith(400);
			expect(mockBackupService.getSnapshotPage).not.toHaveBeenCalled();
			expect(mockBackupService.minioObjectPage).not.toHaveBeenCalled();
		});
		it('starts a comparison with Run now, and reports a held one with its code', async () => {
			mockRequest.params = { id: 'backup-01' };
			mockRequest.method = 'POST';
			mockRequest.query = {};
			mockRequest.body = { retry: true, runNow: true };
			mockBackupService.snapshotComparison.mockResolvedValue({ state: 'preparing' } as any);
			await backupController.snapshotComparison(mockRequest as Request, mockResponse as Response);
			expect(mockBackupService.snapshotComparison).toHaveBeenCalledWith(
				'backup-01',
				'start',
				{},
				true,
				expect.anything(),
				true
			);
			mockBackupService.snapshotComparison.mockRejectedValue(new BackupPriorityError());
			mockRequest.body = {};
			await backupController.snapshotComparison(mockRequest as Request, mockResponse as Response);
			expect(mockStatus).toHaveBeenLastCalledWith(409);
			expect(mockJson).toHaveBeenLastCalledWith(
				expect.objectContaining({ success: false, code: 'backup-priority' })
			);
			mockRequest.body = { runNow: 'true' };
			await backupController.snapshotComparison(mockRequest as Request, mockResponse as Response);
			expect(mockStatus).toHaveBeenLastCalledWith(400);
		});
	});
	describe('getBackupDownload', () => {
		it('should return 400 if backup ID is missing', async () => {
			mockRequest.params = {};

			await backupController.getBackupDownload(mockRequest as Request, mockResponse as Response);

			expect(mockStatus).toHaveBeenCalledWith(400);
			expect(mockJson).toHaveBeenCalledWith({
				success: false,
				error: 'Backup ID is required',
			});
		});

		it('should successfully stream backup download', async () => {
			const mockFileStream = { pipe: mockPipe };
			mockRequest.params = { id: 'backup-123' };
			mockBackupService.getBackupDownload.mockResolvedValue({
				fileName: 'backup.tar',
				fileStream: mockFileStream as any,
			});

			await backupController.getBackupDownload(mockRequest as Request, mockResponse as Response);

			expect(mockBackupService.getBackupDownload).toHaveBeenCalledWith('backup-123');
			expect(mockSetHeader).toHaveBeenCalledWith('Content-Type', 'application/x-tar');
			expect(mockSetHeader).toHaveBeenCalledWith(
				'Content-Disposition',
				'attachment; filename=backup.tar'
			);
			expect(mockSetHeader).toHaveBeenCalledWith('Transfer-Encoding', 'chunked');
			expect(mockPipe).toHaveBeenCalledWith(mockResponse);
		});

		it('should return 500 if service throws an error', async () => {
			mockRequest.params = { id: 'backup-123' };
			mockBackupService.getBackupDownload.mockRejectedValue(new Error('Download failed'));

			await backupController.getBackupDownload(mockRequest as Request, mockResponse as Response);

			expect(mockStatus).toHaveBeenCalledWith(500);
			expect(mockJson).toHaveBeenCalledWith({
				success: false,
				error: 'Failed to get Downloaded file.',
			});
		});
	});

	describe('generateBackupDownload', () => {
		it('should return 400 if backup ID is missing', async () => {
			mockRequest.params = {};

			await backupController.generateBackupDownload(
				mockRequest as Request,
				mockResponse as Response
			);

			expect(mockStatus).toHaveBeenCalledWith(400);
			expect(mockJson).toHaveBeenCalledWith({
				success: false,
				error: 'Backup ID is required',
			});
		});

		it('should successfully generate backup download', async () => {
			mockRequest.params = { id: 'backup-123' };
			mockBackupService.generateBackupDownload.mockResolvedValue('Download link generated');

			await backupController.generateBackupDownload(
				mockRequest as Request,
				mockResponse as Response
			);

			expect(mockBackupService.generateBackupDownload).toHaveBeenCalledWith(
				'backup-123',
				undefined,
				expect.any(AbortSignal)
			);
			expect(mockStatus).toHaveBeenCalledWith(200);
			expect(mockJson).toHaveBeenCalledWith({
				success: true,
				result: 'Download link generated',
			});
		});

		it('should return 500 if service throws an error', async () => {
			mockRequest.params = { id: 'backup-123' };
			mockBackupService.generateBackupDownload.mockRejectedValue(new Error('Generation failed'));

			await backupController.generateBackupDownload(
				mockRequest as Request,
				mockResponse as Response
			);

			expect(mockStatus).toHaveBeenCalledWith(500);
			expect(mockJson).toHaveBeenCalledWith({
				success: false,
				error: 'Failed to generate Download Link.',
			});
		});
	});

	describe('getSnapshotFiles', () => {
		it('should return 400 if backup ID is missing', async () => {
			mockRequest.params = {};

			await backupController.getSnapshotFiles(mockRequest as Request, mockResponse as Response);

			expect(mockStatus).toHaveBeenCalledWith(400);
			expect(mockJson).toHaveBeenCalledWith({
				success: false,
				error: 'Backup ID is required',
			});
		});

		it('should successfully get snapshot files', async () => {
			const mockFiles = [{ name: 'file1.txt', path: '/path/file1.txt' }];
			mockRequest.params = { id: 'backup-123' };
			mockBackupService.getSnapshotFiles.mockResolvedValue(mockFiles as any);

			await backupController.getSnapshotFiles(mockRequest as Request, mockResponse as Response);

			expect(mockBackupService.getSnapshotFiles).toHaveBeenCalledWith('backup-123', undefined);
			expect(mockStatus).toHaveBeenCalledWith(200);
			expect(mockJson).toHaveBeenCalledWith({
				success: true,
				result: mockFiles,
			});
		});

		it('should return 500 if service throws an error', async () => {
			mockRequest.params = { id: 'backup-123' };
			mockBackupService.getSnapshotFiles.mockRejectedValue(new Error('Failed to get files'));

			await backupController.getSnapshotFiles(mockRequest as Request, mockResponse as Response);

			expect(mockStatus).toHaveBeenCalledWith(500);
			expect(mockJson).toHaveBeenCalledWith({
				success: false,
				error: 'Snapshot metadata is unavailable.',
			});
		});
	});

	describe('cancelBackupDownload', () => {
		it('should return 400 if backup ID is missing', async () => {
			mockRequest.params = {};

			await backupController.cancelBackupDownload(mockRequest as Request, mockResponse as Response);

			expect(mockStatus).toHaveBeenCalledWith(400);
			expect(mockJson).toHaveBeenCalledWith({
				success: false,
				error: 'Backup ID is required',
			});
		});

		it('should successfully cancel backup download', async () => {
			mockRequest.params = { id: 'backup-123' };
			mockRequest.query = { planId: 'plan-456' };
			mockBackupService.cancelBackupDownload.mockResolvedValue('Download cancelled');

			await backupController.cancelBackupDownload(mockRequest as Request, mockResponse as Response);

			expect(mockBackupService.cancelBackupDownload).toHaveBeenCalledWith('plan-456', 'backup-123');
			expect(mockStatus).toHaveBeenCalledWith(200);
			expect(mockJson).toHaveBeenCalledWith({
				success: true,
				result: 'Download cancelled',
			});
		});

		it('should return 500 if service throws an error', async () => {
			mockRequest.params = { id: 'backup-123' };
			mockRequest.query = { planId: 'plan-456' };
			mockBackupService.cancelBackupDownload.mockRejectedValue(new Error('Cancel failed'));

			await backupController.cancelBackupDownload(mockRequest as Request, mockResponse as Response);

			expect(mockStatus).toHaveBeenCalledWith(500);
			expect(mockJson).toHaveBeenCalledWith({
				success: false,
				error: 'Failed to cancel Download Generation. Cancel failed',
			});
		});
	});

	describe('deleteBackup', () => {
		it('should return 400 if backup ID is missing', async () => {
			mockRequest.params = {};

			await backupController.deleteBackup(mockRequest as Request, mockResponse as Response);

			expect(mockStatus).toHaveBeenCalledWith(400);
			expect(mockJson).toHaveBeenCalledWith({
				success: false,
				error: 'Backup ID is required',
			});
		});

		it('should successfully delete backup', async () => {
			mockRequest.params = { id: 'backup-123' };
			mockBackupService.deleteBackup.mockResolvedValue({} as any);

			await backupController.deleteBackup(mockRequest as Request, mockResponse as Response);

			expect(mockBackupService.deleteBackup).toHaveBeenCalledWith('backup-123', true);
			expect(mockStatus).toHaveBeenCalledWith(200);
			expect(mockJson).toHaveBeenCalledWith({
				success: true,
				result: 'Removed',
			});
		});

		it('should return 500 if service throws an error', async () => {
			mockRequest.params = { id: 'backup-123' };
			mockBackupService.deleteBackup.mockRejectedValue(new Error('Delete failed'));

			await backupController.deleteBackup(mockRequest as Request, mockResponse as Response);

			expect(mockStatus).toHaveBeenCalledWith(500);
			expect(mockJson).toHaveBeenCalledWith({
				success: false,
				error: 'Delete failed',
			});
		});
	});

	describe('getBackupProgress', () => {
		it('should return 400 if required parameters are missing', async () => {
			mockRequest.params = { id: 'backup-123' };
			mockRequest.query = {};

			await backupController.getBackupProgress(mockRequest as Request, mockResponse as Response);

			expect(mockStatus).toHaveBeenCalledWith(400);
			expect(mockJson).toHaveBeenCalledWith({
				success: false,
				error: 'Backup ID or Device ID is required',
			});
		});

		it('should successfully get backup progress', async () => {
			const mockProgress = { percent_done: 50, bytes_done: 1024 };
			mockRequest.params = { id: 'backup-123' };
			mockRequest.query = { sourceId: 'device-456', sourceType: 'local' };
			mockBackupService.getBackupProgress.mockResolvedValue(mockProgress);

			await backupController.getBackupProgress(mockRequest as Request, mockResponse as Response);

			expect(mockBackupService.getBackupProgress).toHaveBeenCalledWith('backup-123');
			expect(mockStatus).toHaveBeenCalledWith(200);
			expect(mockJson).toHaveBeenCalledWith(mockProgress);
		});

		it('should return 500 if service throws an error', async () => {
			mockRequest.params = { id: 'backup-123' };
			mockRequest.query = { sourceId: 'device-456', sourceType: 'local' };
			mockBackupService.getBackupProgress.mockRejectedValue(new Error('Progress failed'));

			await backupController.getBackupProgress(mockRequest as Request, mockResponse as Response);

			expect(mockStatus).toHaveBeenCalledWith(500);
			expect(mockJson).toHaveBeenCalledWith({
				success: false,
				error: 'Progress failed',
			});
		});
	});

	describe('cancelBackup', () => {
		it('should return 400 if backup ID or planId is missing', async () => {
			mockRequest.params = { id: 'backup-123' };
			mockRequest.query = {};

			await backupController.cancelBackup(mockRequest as Request, mockResponse as Response);

			expect(mockStatus).toHaveBeenCalledWith(400);
			expect(mockJson).toHaveBeenCalledWith({
				success: false,
				error: 'Backup ID is required',
			});
		});

		it('should successfully cancel backup', async () => {
			const mockResult = { success: true, result: 'Cancelled' };
			mockRequest.params = { id: 'backup-123' };
			mockRequest.query = { planId: 'plan-456' };
			mockBackupService.cancelBackup.mockResolvedValue(mockResult);

			await backupController.cancelBackup(mockRequest as Request, mockResponse as Response);

			expect(mockBackupService.cancelBackup).toHaveBeenCalledWith('plan-456', 'backup-123');
			expect(mockStatus).toHaveBeenCalledWith(200);
			expect(mockJson).toHaveBeenCalledWith(mockResult);
		});

		it('should return 500 if service throws an error', async () => {
			mockRequest.params = { id: 'backup-123' };
			mockRequest.query = { planId: 'plan-456' };
			mockBackupService.cancelBackup.mockRejectedValue(new Error('Cancel failed'));

			await backupController.cancelBackup(mockRequest as Request, mockResponse as Response);

			expect(mockStatus).toHaveBeenCalledWith(500);
			expect(mockJson).toHaveBeenCalledWith({
				success: false,
				error: 'Cancel failed',
			});
		});
	});
});
