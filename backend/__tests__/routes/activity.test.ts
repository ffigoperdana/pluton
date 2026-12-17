import request from 'supertest';
import express, { Express } from 'express';
import jwt from 'jsonwebtoken';
import Cookies from 'cookies';
import { createActivityRouter } from '../../src/routes/activity';
import { AppError, NotFoundError } from '../../src/utils/AppError';
import { BackupPriorityError } from '../../src/services/BackupPriorityGuard';
import type {
	ReplicationQueueItem,
	RunningBackupItem,
	ServerActivity,
} from '../../src/services/ServerActivityService';

jest.mock('jsonwebtoken');
jest.mock('cookies');
jest.mock('../../src/services/ConfigService', () => ({
	configService: {
		config: {
			SECRET: 'test-secret',
		},
	},
}));

const ITEM: ServerActivity = {
	id: 'minio:a1b2c3d4e5f60718',
	kind: 'minio-objects',
	state: 'paused',
	label: 'MinIO bucket bucket-01',
	progress: 'Paused',
	plan: { id: 'plan-01', name: 'Example plan' },
	backupId: 'backup-01',
	elapsedMs: 1_000,
	runNow: false,
	canStop: true,
	canRunNow: true,
};
const QUEUED: ReplicationQueueItem = {
	plan: { id: 'plan-02', name: 'Example files' },
	state: 'waiting',
	pending: 3,
	running: 0,
	uncertain: 0,
	position: 1,
	waitingMs: 60_000,
	pausedMs: null,
	destinations: ['Replica SFTP'],
};
const RUNNING: RunningBackupItem = {
	backupId: 'backup-07',
	plan: { id: 'plan-03', name: 'Example filestore' },
	source: 'app-01',
	local: false,
	state: 'running',
	stage: 'backing-up',
	attempt: 1,
	files: 24_376,
	bytes: 25_000_000_000,
	totalFiles: 24_376,
	totalBytes: 25_000_000_000,
	elapsedMs: 240_000,
};

describe('Activity Routes', () => {
	let app: Express;
	let service: {
		list: jest.Mock;
		act: jest.Mock;
		replicationQueue: jest.Mock;
		runningBackups: jest.Mock;
	};

	const setupAuthMock = (authenticated: boolean) => {
		if (authenticated) {
			(Cookies as jest.MockedClass<typeof Cookies>).mockImplementation(
				() =>
					({
						get: jest.fn().mockReturnValue('valid-token'),
					}) as any
			);
			(jwt.verify as jest.Mock).mockImplementation((token, secret, callback) => {
				callback(null, { user: 'testuser' });
			});
		} else {
			(Cookies as jest.MockedClass<typeof Cookies>).mockImplementation(
				() =>
					({
						get: jest.fn().mockReturnValue(null),
					}) as any
			);
		}
	};

	beforeEach(() => {
		jest.clearAllMocks();
		service = {
			list: jest.fn().mockResolvedValue([ITEM]),
			act: jest.fn().mockResolvedValue({ done: true }),
			replicationQueue: jest.fn().mockResolvedValue([QUEUED]),
			runningBackups: jest.fn().mockResolvedValue([RUNNING]),
		};
		app = express();
		app.use(express.json());
		app.use('/api/activity', createActivityRouter(service));
		setupAuthMock(true);
	});

	describe('authentication', () => {
		it.each([
			['get', '/api/activity'],
			['post', '/api/activity/minio:a1b2c3d4e5f60718/stop'],
			['post', '/api/activity/minio:a1b2c3d4e5f60718/run-now'],
		] as const)('refuses %s %s without a session', async (method, url) => {
			setupAuthMock(false);
			const result = await request(app)[method](url);
			expect(result.status).toBe(401);
			expect(service.list).not.toHaveBeenCalled();
			expect(service.replicationQueue).not.toHaveBeenCalled();
			expect(service.runningBackups).not.toHaveBeenCalled();
			expect(service.act).not.toHaveBeenCalled();
		});

		it('refuses a session whose token does not verify', async () => {
			(jwt.verify as jest.Mock).mockImplementation((token, secret, callback) => {
				callback(new Error('invalid signature'), undefined);
			});
			const result = await request(app).post('/api/activity/minio:a1b2c3d4e5f60718/stop');
			expect(result.status).toBe(401);
			expect(service.act).not.toHaveBeenCalled();
		});
	});

	describe('GET /', () => {
		it('lists the activity without caching it', async () => {
			const result = await request(app).get('/api/activity');
			expect(result.status).toBe(200);
			expect(result.headers['cache-control']).toBe('private, no-store');
			expect(result.body).toEqual({
				success: true,
				result: { items: [ITEM], replication: [QUEUED], backups: [RUNNING] },
			});
			expect(service.list).toHaveBeenCalledTimes(1);
			expect(service.runningBackups).toHaveBeenCalledTimes(1);
		});

		it('lists an empty activity', async () => {
			service.list.mockResolvedValue([]);
			service.replicationQueue.mockResolvedValue([]);
			service.runningBackups.mockResolvedValue([]);
			const result = await request(app).get('/api/activity');
			expect(result.status).toBe(200);
			expect(result.body).toEqual({
				success: true,
				result: { items: [], replication: [], backups: [] },
			});
		});

		it('still lists the activity when the replication queue cannot be read, without the reason', async () => {
			service.replicationQueue.mockRejectedValue(
				new Error('SQLITE_BUSY /var/lib/pluton/db.sqlite')
			);
			const result = await request(app).get('/api/activity');
			expect(result.status).toBe(200);
			expect(result.body).toEqual({
				success: true,
				result: { items: [ITEM], replication: null, backups: [RUNNING] },
			});
			expect(JSON.stringify(result.body)).not.toContain('SQLITE_BUSY');
		});

		it('still lists the activity when the backups in progress cannot be read, without the reason', async () => {
			service.runningBackups.mockRejectedValue(new Error('SQLITE_BUSY /var/lib/pluton/db.sqlite'));
			const result = await request(app).get('/api/activity');
			expect(result.status).toBe(200);
			expect(result.body).toEqual({
				success: true,
				result: { items: [ITEM], replication: [QUEUED], backups: null },
			});
			expect(JSON.stringify(result.body)).not.toContain('SQLITE_BUSY');
		});

		it('passes on the status of an application error', async () => {
			service.list.mockRejectedValue(new AppError(503, 'Activity is starting.'));
			const result = await request(app).get('/api/activity');
			expect(result.status).toBe(503);
			expect(result.body).toEqual({ success: false, error: 'Activity is starting.' });
		});

		it('answers an unexpected failure with a generic message', async () => {
			service.list.mockRejectedValue(new Error('SQLITE_BUSY /var/lib/pluton/db.sqlite'));
			const result = await request(app).get('/api/activity');
			expect(result.status).toBe(500);
			expect(result.headers['cache-control']).toBe('private, no-store');
			expect(result.body).toEqual({ success: false, error: 'Server activity is unavailable.' });
			expect(JSON.stringify(result.body)).not.toContain('SQLITE_BUSY');
		});
	});

	describe.each(['stop', 'run-now'] as const)('POST /:id/%s', action => {
		const url = `/api/activity/minio:a1b2c3d4e5f60718/${action}`;

		it('acts on the selected activity', async () => {
			const result = await request(app).post(url);
			expect(result.status).toBe(200);
			expect(result.headers['cache-control']).toBe('private, no-store');
			expect(result.body).toEqual({ success: true, result: { done: true } });
			expect(service.act).toHaveBeenCalledTimes(1);
			expect(service.act).toHaveBeenCalledWith('minio:a1b2c3d4e5f60718', action);
		});

		it.each(['?force=1', '?id=minio:b1b2c3d4e5f60718', '?a'])(
			'refuses a query string %p with 400',
			async query => {
				const result = await request(app).post(`${url}${query}`);
				expect(result.status).toBe(400);
				expect(result.body).toEqual({ success: false, error: 'Select one activity.' });
				expect(service.act).not.toHaveBeenCalled();
			}
		);

		it('ignores a request body and acts only on the ID in the path', async () => {
			await request(app).post(url).send({ id: 'attachment:b1b2c3d4e5f60718', action: 'other' });
			expect(service.act).toHaveBeenCalledWith('minio:a1b2c3d4e5f60718', action);
		});

		it('passes on a 404 for an activity that has finished', async () => {
			service.act.mockRejectedValue(new NotFoundError('This activity has already finished.'));
			const result = await request(app).post(url);
			expect(result.status).toBe(404);
			expect(result.body).toEqual({
				success: false,
				error: 'This activity has already finished.',
			});
		});

		it('passes on a 400 for a malformed ID', async () => {
			service.act.mockRejectedValue(new AppError(400, 'Select one activity.'));
			const result = await request(app).post(`/api/activity/not-an-id/${action}`);
			expect(result.status).toBe(400);
			expect(service.act).toHaveBeenCalledWith('not-an-id', action);
		});

		it('passes on a backup priority conflict', async () => {
			service.act.mockRejectedValue(new BackupPriorityError());
			const result = await request(app).post(url);
			expect(result.status).toBe(409);
			expect(result.body.success).toBe(false);
		});

		it('answers an unexpected failure with a generic message', async () => {
			service.act.mockRejectedValue(new Error('/srv/private/index-key'));
			const result = await request(app).post(url);
			expect(result.status).toBe(500);
			expect(result.body).toEqual({
				success: false,
				error: 'The activity could not be changed.',
			});
		});

		it('is not routed for GET', async () => {
			const result = await request(app).get(url);
			expect(result.status).toBe(404);
			expect(service.act).not.toHaveBeenCalled();
			expect(service.list).not.toHaveBeenCalled();
		});
	});

	it.each([
		['post', '/api/activity'],
		['post', '/api/activity/minio:a1b2c3d4e5f60718/delete'],
		['delete', '/api/activity/minio:a1b2c3d4e5f60718'],
		['get', '/api/activity/minio:a1b2c3d4e5f60718'],
	] as const)('does not route %s %s', async (method, url) => {
		const result = await request(app)[method](url);
		expect(result.status).toBe(404);
		expect(service.act).not.toHaveBeenCalled();
		expect(service.list).not.toHaveBeenCalled();
	});
});
