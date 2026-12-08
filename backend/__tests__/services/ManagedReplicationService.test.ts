import Cryptr from 'cryptr';
import { ManagedReplicationService } from '../../src/services/ManagedReplicationService';
import { ManagedReplicationError } from '../../src/utils/restic/ManagedReplicationExecutor';
import { REPLICATION_PROGRESS } from '../../src/utils/restic/replicationProgress';
import { AppError } from '../../src/utils/AppError';
import { storageRcloneOptions } from '../../src/utils/storageSecurity';
import { serverLogger } from '../../src/utils/logger';

// Assert the structured job log without routing it through the suite's real Pino transport.
jest.mock('../../src/utils/logger', () => ({ serverLogger: { info: jest.fn(), warn: jest.fn() } }));

jest.mock('../../src/utils/storageSecurity', () => ({
	isHcpMode: jest.requireActual('../../src/utils/storageSecurity').isHcpMode,
	storageRcloneOptions: jest.fn(() => ({ type: 's3', endpoint: 'https://s3.example.internal', no_check_bucket: 'true', access_key_id: 'synthetic-key', secret_access_key: 'synthetic-secret' })),
	canonicalS3RepositoryIdentity: jest.fn((storage, path) => ({ authority: 'https://s3.example.internal/bucket-01', prefix: path.split('/').slice(1).join('/'), fingerprint: (storage.id === 'mirror-02' ? 'e' : 'd').repeat(64) })),
	trustEnvironment: jest.fn(() => ({ RCLONE_CA_CERT: '/operator/ca.pem' })),
}));

const secret = 'synthetic-replication-test-secret';
const snapshotId = 'a'.repeat(64);
const replica = (id = '01') => ({ replicationId: `replica-${id}`, storageId: `mirror-${id}`, storagePath: `bucket-01/owned-${id}`, storageName: `Mirror ${id}`, storageType: 's3compatible', addedAt: 1 });

function fixture() {
	const plan: any = { id: 'plan-01', sourceId: 'device-01', sourceType: 'device', storageId: 'primary', storagePath: 'managed/plan-01', method: 'backup', settings: { replication: { enabled: true, storages: [replica()] } } };
	const backup: any = { id: 'backup-01', planId: plan.id, sourceId: plan.sourceId, sourceType: 'device', method: 'backup', storageId: plan.storageId, storagePath: plan.storagePath, status: 'completed', inProgress: false, success: true, encryption: true, completionStats: { snapshot_id: snapshotId } };
	const repository = { id: 'repository-01', planId: plan.id, agentId: 'agent-01', storageId: plan.storageId, storagePath: plan.storagePath, initializedAt: new Date(), encryptedPassword: new Cryptr(secret).encrypt('synthetic-repository-password') };
	const rows: any[] = [];
	const paused = new Map<string, number>();
	const destinations = new Map<string, any>();
	const jobs: any = {
		completedBackupCandidates: jest.fn(() => rows.length ? [] : [backup.id]), markInterrupted: jest.fn(),
		listByBackup: jest.fn(() => rows), listRunnable: jest.fn(() => rows.filter(row => row.status === 'pending' && !paused.has(row.planId))),
		getById: jest.fn(id => rows.find(row => row.id === id)),
		pausePlan: jest.fn(planId => { if (!paused.has(planId)) paused.set(planId, Date.now()); return paused.get(planId); }),
		resumePlan: jest.fn(planId => paused.delete(planId)),
		pausedAt: jest.fn(planId => paused.get(planId) ?? null),
		reserveDestination: jest.fn(binding => { const row = { ...binding, initState: 'ready', actualRepositoryId: 'c'.repeat(64) }; destinations.set(binding.destinationFingerprint, row); return row; }),
		enqueue: jest.fn(input => { const row = { ...input, status: 'pending', attempts: 0 }; rows.push(row); return row; }),
		claim: jest.fn((id, token) => { const row = rows.find(row => row.id === id); if (!row || paused.has(row.planId) || rows.some(row => ['running', 'uncertain'].includes(row.status))) return null; Object.assign(row, { status: 'running', ownerToken: token, attempts: row.attempts + 1 }); return row; }),
		getDestination: jest.fn(fp => destinations.get(fp)),
		beginInitialization: jest.fn(() => true), finalizeInitialization: jest.fn(() => true),
		finish: jest.fn((id, token, result) => { const row = rows.find(row => row.id === id); if (row.ownerToken !== token || row.status !== 'running') return false; Object.assign(row, { ...result, lastErrorCode: result.failureCode, verifiedAt: result.status === 'completed' ? Date.now() : null }); return true; }),
		retry: jest.fn(id => { const row = rows.find(row => row.id === id); if (['failed', 'cancelled'].includes(row?.status)) { row.status = 'pending'; return true; } return false; }),
		requeue: jest.fn((id, token) => { const row = rows.find(row => row.id === id); if (row?.ownerToken !== token || row.status !== 'running') return false; Object.assign(row, { status: 'pending', ownerToken: null, lastErrorCode: null }); return true; }),
		// The store's per-plan summary of these rows (docs/ACTIVITY_REPLICATION_QUEUE.md).
		queueByPlan: jest.fn(() => [...new Set([...rows.map(row => row.planId), ...paused.keys()])].map(planId => {
			const own = rows.filter(row => row.planId === planId);
			const of = (status: string) => own.filter(row => row.status === status).length;
			return { planId, pending: of('pending'), running: of('running'), uncertain: of('uncertain'), waitingSince: of('pending') ? 1 : null, pausedAt: paused.get(planId) ?? null, destinationStorageIds: [] };
		})),
	};
	const backups: any = { getById: jest.fn(() => backup), getAll: jest.fn(() => [backup]), update: jest.fn((id, patch) => { Object.assign(backup, patch); return backup; }) };
	const plans: any = { getById: jest.fn(() => plan), getAll: jest.fn(() => []) };
	const repositories: any = { getByPlanId: jest.fn(() => repository) };
	const agents: any = { getAgentById: jest.fn(() => ({ agentId: 'agent-01', deviceId: 'device-01' })) };
	// The SFTP primary replicates to S3 replicas; tests override only the mirror records.
	const mirrorStorage: any = jest.fn((id: string) => ({ id, name: 'Mirror', type: 's3compatible', settings: { hcp_mode: true } }));
	const storages: any = { getById: jest.fn((id: string) => id === 'primary' ? { id, name: 'Primary', type: 'sftp', settings: {} } : mirrorStorage(id)) };
	const remote: any = { getSftpRecoveryOptions: jest.fn(() => ({ host: 'sftp.example.internal', user: 'fixture', pass: 'synthetic-pass' })) };
	const proof = { repositoryConfigId: 'b'.repeat(64), snapshot: { id: snapshotId, tree: 'f'.repeat(64), paths: ['/srv/example-app'], tags: ['pluton-plan-plan-01', 'pluton-backup-backup-01'] } };
	const executor: any = { inspectSource: jest.fn(async () => proof), copy: jest.fn(async () => ({ snapshotId: 'e'.repeat(64), repositoryConfigId: 'c'.repeat(64) })) };
	const create = () => new ManagedReplicationService(jobs, backups, plans, repositories, agents, storages, remote, executor, secret);
	return { service: create(), create, plan, backup, repository, rows, jobs, backups, plans, agents, storages, mirrorStorage, executor, proof, destinations, remote };
}

describe('Managed Agent server replication', () => {
	it.each([undefined, false, 'false'])('refuses managed custom S3 without protected existing-bucket mode (%s)', async hcp_mode => {
		const f = fixture(); f.mirrorStorage.mockImplementation((id: string) => ({ id, type: 's3compatible', settings: { hcp_mode } }));
		await expect(f.service.validatePlan(f.plan)).rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining('protected HCP') });
		await f.service.enqueueBackup('backup-01'); expect(f.jobs.enqueue).not.toHaveBeenCalled();
	});
	it('refuses an HCP endpoint disguised as the AWS provider, but admits the ordinary AWS endpoint', async () => {
		const f = fixture(); f.mirrorStorage.mockImplementation((id: string) => ({ id, type: 's3', settings: {} }));
		await expect(f.service.validatePlan(f.plan)).rejects.toMatchObject({ statusCode: 400 });
		jest.mocked(storageRcloneOptions).mockReturnValueOnce({ type: 's3', endpoint: 'https://s3.us-east-1.amazonaws.com' });
		await expect(f.service.validatePlan(f.plan)).resolves.toBeUndefined();
		jest.mocked(storageRcloneOptions).mockReturnValueOnce({ type: 's3', endpoint: 'https://s3.amazonaws.com.attacker.example' });
		await expect(f.service.validatePlan(f.plan)).rejects.toMatchObject({ statusCode: 400 });
	});
	it.each([0, 1, 2])('accepts %s replicas with zero disabled', async count => {
		const f = fixture(); f.plan.settings.replication = { enabled: count > 0, storages: [replica(), replica('02')].slice(0, count) };
		await expect(f.service.validatePlan(f.plan)).resolves.toBeUndefined();
	});
	it('rejects more than two even when disabled', async () => {
		const f = fixture(); f.plan.settings.replication = { enabled: false, storages: [replica(), replica('02'), replica('03')] };
		await expect(f.service.validatePlan(f.plan)).rejects.toMatchObject({ statusCode: 400 });
	});
	it('rejects zero enabled, duplicate IDs, primary destination and unsupported storage', async () => {
		for (const change of [
			(f: ReturnType<typeof fixture>) => { f.plan.settings.replication.storages = []; },
			(f: ReturnType<typeof fixture>) => { f.plan.settings.replication.storages = [replica(), replica()]; },
			(f: ReturnType<typeof fixture>) => { f.plan.settings.replication.storages[0].storageId = 'primary'; },
			(f: ReturnType<typeof fixture>) => { f.mirrorStorage.mockReturnValue({ type: 'ftp' }); },
		]) { const f = fixture(); change(f); await expect(f.service.validatePlan(f.plan)).rejects.toMatchObject({ statusCode: 400 }); }
	});
	it('verifies completed source before enqueue and idempotently projects each destination', async () => {
		const f = fixture(); await f.service.enqueueBackup('backup-01'); await f.service.enqueueBackup('backup-01');
		expect(f.rows).toHaveLength(1); expect(f.executor.inspectSource).toHaveBeenCalledTimes(1);
		expect(f.rows[0]).toMatchObject({ sourceSnapshotId: snapshotId, sourceTreeId: 'f'.repeat(64), repositoryId: 'repository-01', agentId: 'agent-01', destinationStoragePath: 'bucket-01/owned-01' });
		expect(JSON.stringify(f.rows)).not.toContain('synthetic-pass'); expect(JSON.stringify(f.rows)).not.toContain('synthetic-key');
	});
	it.each(['pending', 'failed', 'cancelled'])('rejects incomplete/unsuccessful backup %s without copy', async status => {
		const f = fixture(); f.backup.status = status; await f.service.enqueueBackup('backup-01');
		expect(f.jobs.enqueue).not.toHaveBeenCalled(); expect(f.executor.copy).not.toHaveBeenCalled(); expect(f.backup.mirrors[0].status).toBe('failed');
	});
	it.each(['snapshot', 'agent', 'storage', 'path', 'ciphertext'])('rejects source %s mismatch', async field => {
		const f = fixture();
		if (field === 'snapshot') f.backup.completionStats.snapshot_id = 'abcd1234';
		if (field === 'agent') f.agents.getAgentById.mockReturnValue({ deviceId: 'other-device' });
		if (field === 'storage') f.backup.storageId = 'other-storage';
		if (field === 'path') f.repository.storagePath = 'other/path';
		if (field === 'ciphertext') f.repository.encryptedPassword = 'invalid-ciphertext';
		await f.service.enqueueBackup('backup-01'); expect(f.jobs.enqueue).not.toHaveBeenCalled(); expect(f.backup.mirrors[0].status).toBe('failed');
	});
	it('keeps primary SUCCESS when one replica fails and a second succeeds', async () => {
		const f = fixture(); f.plan.settings.replication.storages.push(replica('02'));
		f.executor.copy.mockRejectedValueOnce(new ManagedReplicationError('repository-locked'));
		await f.service.enqueueBackup('backup-01'); await f.service.tick();
		expect(f.backup).toMatchObject({ status: 'completed', success: true });
		expect(f.backup.mirrors.map((mirror: any) => mirror.status)).toEqual(['failed', 'completed']);
		expect(f.rows[1].destinationSnapshotId).toBe('e'.repeat(64));
	});
	it('logs the failed step and closed facts of a replica job without provider text or credentials', async () => {
		const f = fixture();
		const warn = serverLogger.warn as jest.Mock;
		warn.mockClear();
		f.executor.copy.mockRejectedValueOnce(
			new ManagedReplicationError('no-space-left', { step: 'copy', exitCode: 1, signal: null })
		);
		await f.service.enqueueBackup('backup-01'); await f.service.tick();
		expect(f.rows[0]).toMatchObject({ status: 'failed', lastErrorCode: 'no-space-left' });
		const [fields] = warn.mock.calls.find(([entry]) => entry.event === 'managed_replication_job_failed');
		expect(fields).toMatchObject({ jobId: f.rows[0].id, planId: 'plan-01', backupId: 'backup-01', replicationId: 'replica-01', attempt: 1, code: 'no-space-left', step: 'copy', exitCode: 1 });
		expect(fields.durationMs).toEqual(expect.any(Number));
		expect(JSON.stringify(warn.mock.calls)).not.toMatch(/synthetic-(?:pass|secret|key|repository-password)|example\.internal|bucket-01|managed\/plan-01/);
	});
	it('logs only the error type for an unexpected failure and a completion with its duration', async () => {
		const f = fixture();
		const warn = serverLogger.warn as jest.Mock;
		const info = serverLogger.info as jest.Mock;
		warn.mockClear(); info.mockClear();
		f.executor.copy.mockRejectedValueOnce(new TypeError('synthetic private detail /srv/example-app'));
		await f.service.enqueueBackup('backup-01'); await f.service.tick();
		const [fields] = warn.mock.calls.find(([entry]) => entry.event === 'managed_replication_job_failed');
		expect(fields).toMatchObject({ code: 'execution-failed', step: 'unrecorded', errorType: 'TypeError' });
		expect(JSON.stringify(fields)).not.toContain('synthetic private detail');
		await f.service.retryFailed('backup-01'); await f.service.tick();
		expect(info.mock.calls.some(([entry]) => entry.event === 'managed_replication_job_completed' && entry.attempt === 2 && typeof entry.durationMs === 'number')).toBe(true);
	});
	it('retains a second destination admission failure beside durable state and supports explicit recovery', async () => {
		const f = fixture(); f.plan.settings.replication.storages.push(replica('02'));
		const reserve = f.jobs.reserveDestination.getMockImplementation();
		f.jobs.reserveDestination.mockImplementation((input: any) => { if (input.replicationId === 'replica-02') throw new AppError(409, 'synthetic private details'); return reserve(input); });
		await f.service.enqueueBackup('backup-01');
		expect(f.backup.mirrors).toEqual(expect.arrayContaining([expect.objectContaining({ replicationId: 'replica-02', status: 'failed', lastErrorCode: 'admission-409' })]));
		await f.service.tick(); expect(f.backup.mirrors.map((mirror: any) => mirror.status)).toEqual(['completed', 'failed']);
		expect(JSON.stringify(f.backup.mirrors)).not.toContain('private details');
		f.jobs.reserveDestination.mockImplementation(reserve);
		await f.service.retryFailed('backup-01', 'replica-02'); await f.service.tick();
		expect(f.rows).toHaveLength(2); expect(f.backup.mirrors.map((mirror: any) => mirror.status)).toEqual(['completed', 'completed']);
	});
	it('rejects parallel managed execution rather than pretending the shared slot is concurrent', async () => {
		const f = fixture(); f.plan.settings.replication.concurrent = true;
		await expect(f.service.validatePlan(f.plan)).rejects.toMatchObject({ statusCode: 400 });
	});
	it('reconstructs pending work after process restart without a second enqueue or completed copy', async () => {
		const f = fixture(); await f.service.enqueueBackup('backup-01');
		await f.create().rescanCompleted(); await f.create().tick(); await f.create().tick();
		expect(f.jobs.enqueue).toHaveBeenCalledTimes(1); expect(f.executor.copy).toHaveBeenCalledTimes(1);
	});
	it('refuses stale repository or completion metadata before any copy', async () => {
		const f = fixture(); await f.service.enqueueBackup('backup-01'); f.backup.completionStats.sourcePaths = ['/srv/changed'];
		await f.service.tick(); expect(f.executor.copy).not.toHaveBeenCalled(); expect(f.rows[0].lastErrorCode).toBe('source-binding-changed');
	});
	it('retains uncertain initialization and never automatically retries it', async () => {
		const f = fixture(); await f.service.enqueueBackup('backup-01');
		f.executor.copy.mockImplementation(async () => { f.destinations.get('d'.repeat(64)).initState = 'initializing'; throw new ManagedReplicationError('timeout'); });
		await f.service.tick(); expect(f.rows[0].status).toBe('uncertain');
		await expect(f.service.retryFailed('backup-01')).rejects.toMatchObject({ statusCode: 409 });
		await f.service.tick(); expect(f.executor.copy).toHaveBeenCalledTimes(1);
	});
	it('explicit retry verifies again and can recover a partial copy safely', async () => {
		const f = fixture(); f.executor.copy.mockRejectedValueOnce(new ManagedReplicationError('timeout'));
		await f.service.enqueueBackup('backup-01'); await f.service.tick();
		// A timeout reported by the executor itself is not the end of a turn: it is not queued again.
		expect(f.rows[0]).toMatchObject({ status: 'failed', lastErrorCode: 'timeout' });
		expect(f.jobs.requeue).not.toHaveBeenCalled();
		await f.service.retryFailed('backup-01'); await f.service.tick();
		expect(f.rows[0]).toMatchObject({ status: 'completed', attempts: 2 });
	});
	/** Runs one copy that only ends when the turn limit aborts it. */
	async function runTurnToLimit(f: ReturnType<typeof fixture>, before?: () => void) {
		let started!: () => void;
		const copying = new Promise<void>(resolve => { started = resolve; });
		let aborted = false;
		f.executor.copy.mockImplementationOnce(async ({ signal }: { signal: AbortSignal }) => {
			started();
			before?.();
			await new Promise<void>(resolve => signal.addEventListener('abort', () => { aborted = true; resolve(); }, { once: true }));
			throw new ManagedReplicationError('cancelled', { step: 'copy' });
		});
		const tick = f.service.tick(); await copying;
		await jest.advanceTimersByTimeAsync(6 * 60 * 60_000);
		expect(aborted).toBe(false);
		expect(f.rows[0]).toMatchObject({ status: 'running' });
		await jest.advanceTimersByTimeAsync(REPLICATION_PROGRESS.limitMs - 6 * 60 * 60_000); await tick;
		expect(aborted).toBe(true);
	}
	it('lets a long first copy run past thirty minutes, then queues it again at the end of its turn', async () => {
		const f = fixture(); await f.service.enqueueBackup('backup-01');
		jest.useFakeTimers();
		try {
			await runTurnToLimit(f);
			expect(f.rows[0]).toMatchObject({ status: 'pending', attempts: 1, lastErrorCode: null, ownerToken: null });
			expect(serverLogger.info).toHaveBeenCalledWith(
				expect.objectContaining({ event: 'managed_replication_job_requeued', backupId: 'backup-01', attempt: 1, step: 'copy', durationMs: REPLICATION_PROGRESS.limitMs }),
				expect.any(String)
			);
			expect(serverLogger.warn).not.toHaveBeenCalledWith(expect.objectContaining({ event: 'managed_replication_job_failed' }), expect.any(String));
			// The next turn continues the same job; the default copy now completes.
			await f.service.tick();
			expect(f.executor.copy).toHaveBeenCalledTimes(2);
			expect(f.rows[0]).toMatchObject({ status: 'completed', attempts: 2 });
		} finally { jest.useRealTimers(); }
	});
	it('fails a job as timeout when its last turn ends, without queueing it again', async () => {
		const f = fixture(); await f.service.enqueueBackup('backup-01');
		f.rows[0].attempts = REPLICATION_PROGRESS.turns - 1;
		jest.useFakeTimers();
		try {
			await runTurnToLimit(f);
			expect(f.rows[0]).toMatchObject({ status: 'failed', lastErrorCode: 'timeout', attempts: REPLICATION_PROGRESS.turns });
			expect(f.jobs.requeue).not.toHaveBeenCalled();
			await f.service.tick(); expect(f.executor.copy).toHaveBeenCalledTimes(1);
		} finally { jest.useRealTimers(); }
	});
	it('keeps a turn that ends during destination initialization uncertain', async () => {
		const f = fixture(); await f.service.enqueueBackup('backup-01');
		jest.useFakeTimers();
		try {
			await runTurnToLimit(f, () => { f.destinations.get('d'.repeat(64)).initState = 'initializing'; });
			expect(f.rows[0]).toMatchObject({ status: 'uncertain', lastErrorCode: 'timeout' });
			expect(f.jobs.requeue).not.toHaveBeenCalled();
		} finally { jest.useRealTimers(); }
	});
	/** A queued job of another plan, with the same verified source binding as the fixture job. */
	const queueOther = (f: ReturnType<typeof fixture>, id: string, planId: string) =>
		f.rows.push({ ...f.rows[0], id, planId, status: 'pending', ownerToken: null, attempts: 0, lastErrorCode: null });
	/** Starts a copy that runs until it is aborted, or until `release` is called. */
	function blockingCopy(f: ReturnType<typeof fixture>) {
		let started!: () => void, release!: () => void;
		const copying = new Promise<void>(resolve => { started = resolve; });
		f.executor.copy.mockImplementationOnce(({ signal }: { signal: AbortSignal }) => new Promise((resolve, reject) => {
			started();
			signal.addEventListener('abort', () => reject(new ManagedReplicationError('cancelled', { step: 'copy' })), { once: true });
			release = () => resolve({ snapshotId: 'e'.repeat(64), repositoryConfigId: 'c'.repeat(64) });
		}));
		return { copying, release: () => release() };
	}
	it('pausing a plan stops its running copy, queues it again and holds the plan until Resume', async () => {
		const f = fixture(); await f.service.enqueueBackup('backup-01');
		const copy = blockingCopy(f);
		const tick = f.service.tick(); await copy.copying;
		await expect(f.service.pausePlan('plan-01')).resolves.toEqual({ pausedAt: expect.any(Number), stopping: true });
		await tick;
		expect(f.rows[0]).toMatchObject({ status: 'pending', attempts: 1, lastErrorCode: null, ownerToken: null });
		expect(serverLogger.info).toHaveBeenCalledWith(
			expect.objectContaining({ event: 'managed_replication_job_paused', backupId: 'backup-01', step: 'copy' }),
			expect.any(String)
		);
		expect(serverLogger.warn).not.toHaveBeenCalled();
		expect(f.service.pausedAt('plan-01')).toEqual(expect.any(Number));
		// While paused, the job waits and is never claimed.
		await f.service.tick(); expect(f.executor.copy).toHaveBeenCalledTimes(1);
		await expect(f.service.resumePlan('plan-01')).resolves.toBe(true);
		await f.service.tick();
		expect(f.executor.copy).toHaveBeenCalledTimes(2);
		expect(f.rows[0]).toMatchObject({ status: 'completed', attempts: 2 });
		await expect(f.service.resumePlan('plan-01')).resolves.toBe(false);
	});
	it('lets another plan run while one plan is paused', async () => {
		const f = fixture(); await f.service.enqueueBackup('backup-01');
		queueOther(f, 'job-other', 'plan-02');
		await f.service.pausePlan('plan-01');
		await f.service.tick();
		expect(f.jobs.claim.mock.calls.map(call => call[0])).toEqual(['job-other']);
		expect(f.rows[0]).toMatchObject({ status: 'pending', attempts: 0 });
		expect(f.rows[1]).toMatchObject({ status: 'completed', attempts: 1 });
	});
	it('does not stop a copy of another plan', async () => {
		const f = fixture(); await f.service.enqueueBackup('backup-01');
		const copy = blockingCopy(f);
		const tick = f.service.tick(); await copy.copying;
		await expect(f.service.pausePlan('plan-02')).resolves.toMatchObject({ stopping: false });
		copy.release(); await tick;
		expect(f.rows[0]).toMatchObject({ status: 'completed', attempts: 1 });
	});
	it('lets destination initialization finish, then stops before the copy when the plan was paused meanwhile', async () => {
		const f = fixture(); await f.service.enqueueBackup('backup-01');
		const destination = f.destinations.get('d'.repeat(64));
		destination.initState = 'uninitialized';
		f.jobs.finalizeInitialization.mockImplementation(() => { destination.initState = 'ready'; return true; });
		let initializing!: () => void, initialized!: () => void;
		const started = new Promise<void>(resolve => { initializing = resolve; });
		const gate = new Promise<void>(resolve => { initialized = resolve; });
		f.executor.copy.mockImplementationOnce(async ({ signal, beginInitialization, bindRepository }: any) => {
			await beginInitialization(); destination.initState = 'initializing'; initializing();
			await gate; await bindRepository('c'.repeat(64));
			// The real executor refuses to start `restic copy` with an aborted signal.
			if (signal.aborted) throw new ManagedReplicationError('cancelled', { step: 'copy' });
			return { snapshotId: 'e'.repeat(64), repositoryConfigId: 'c'.repeat(64) };
		});
		const tick = f.service.tick(); await started;
		// Initialization is not interrupted.
		await expect(f.service.pausePlan('plan-01')).resolves.toMatchObject({ stopping: false });
		initialized(); await tick;
		expect(destination.initState).toBe('ready');
		expect(f.rows[0]).toMatchObject({ status: 'pending', attempts: 1, lastErrorCode: null });
		expect(serverLogger.info).toHaveBeenCalledWith(expect.objectContaining({ event: 'managed_replication_job_paused', step: 'copy' }), expect.any(String));
	});
	it('gives the slot to another plan after a turn, ahead of the same plan\'s other queued backups', async () => {
		const f = fixture(); await f.service.enqueueBackup('backup-01');
		queueOther(f, 'job-same-plan', 'plan-01');
		queueOther(f, 'job-other-plan', 'plan-02');
		jest.useFakeTimers();
		try {
			await runTurnToLimit(f);
			// The turn ends the tick, so the same plan's next job is not claimed in that loop.
			expect(f.jobs.claim.mock.calls.map(call => call[0])).toEqual([f.rows[0].id]);
			// Activity shows the other plan next in line.
			expect((await f.service.queue()).map(({ planId, position }) => [planId, position])).toEqual([['plan-01', 2], ['plan-02', 1]]);
			await f.service.tick();
			expect(f.jobs.claim.mock.calls.map(call => call[0])).toEqual([f.rows[0].id, 'job-other-plan', f.rows[0].id, 'job-same-plan']);
		} finally { jest.useRealTimers(); }
	});
	it('lists the queue per plan with each waiting plan\'s place in line, never for a copying or paused plan', async () => {
		const f = fixture(); await f.service.enqueueBackup('backup-01');
		queueOther(f, 'job-same-plan', 'plan-01');
		queueOther(f, 'job-plan-02', 'plan-02');
		queueOther(f, 'job-plan-03', 'plan-03');
		const line = async () => (await f.service.queue()).map(({ planId, position }) => [planId, position]);
		expect(await line()).toEqual([['plan-01', 1], ['plan-02', 2], ['plan-03', 3]]);
		const copy = blockingCopy(f);
		const tick = f.service.tick(); await copy.copying;
		// The copying plan has no place in line, even with more of its copies waiting.
		expect(await f.service.queue()).toEqual([
			expect.objectContaining({ planId: 'plan-01', running: 1, pending: 1, position: null }),
			expect.objectContaining({ planId: 'plan-02', position: 1 }),
			expect.objectContaining({ planId: 'plan-03', position: 2 }),
		]);
		await f.service.pausePlan('plan-02');
		expect(await line()).toEqual([['plan-01', null], ['plan-02', null], ['plan-03', 1]]);
		expect((await f.service.queue())[1]).toMatchObject({ pausedAt: expect.any(Number) });
		// Listing the queue claims nothing.
		expect(f.jobs.claim).toHaveBeenCalledTimes(1);
		copy.release(); await tick;
	});
	it('keeps uncertain child termination fenced even when the operation timed out', async () => {
		const f = fixture(); await f.service.enqueueBackup('backup-01');
		jest.useFakeTimers();
		try {
			let started!: () => void;
			const copying = new Promise<void>(resolve => { started = resolve; });
			f.executor.copy.mockImplementation(async ({ signal }: { signal: AbortSignal }) => {
				started();
				await new Promise<void>(resolve => signal.addEventListener('abort', () => resolve(), { once: true }));
				throw new ManagedReplicationError('execution-uncertain');
			});
			const tick = f.service.tick(); await copying;
			await jest.advanceTimersByTimeAsync(REPLICATION_PROGRESS.limitMs); await tick;
			expect(f.rows[0]).toMatchObject({ status: 'uncertain', lastErrorCode: 'execution-uncertain' });
			await expect(f.service.retryFailed('backup-01')).rejects.toMatchObject({ statusCode: 409 });
			await f.service.tick(); expect(f.executor.copy).toHaveBeenCalledTimes(1);
		} finally { jest.useRealTimers(); }
	});
	it('rejects cross-plan alias overlap before reserving a destination', async () => {
		const f = fixture(); f.plans.getAll.mockReturnValue([{ id: 'other-plan', storageId: 'mirror-01', storagePath: 'bucket-01/owned-01/child', settings: {} }]);
		await expect(f.service.validatePlan(f.plan)).rejects.toMatchObject({ statusCode: 409 });
	});
	it('requires completed SQL metadata before an artifact-bearing plan is replicated', async () => {
		const f = fixture(); f.plan.settings.remoteLifecycle = { version: 1, database: { engine: 'mysql', host: 'localhost', port: 3306, tls: 'local', database: 'fixture', username: 'fixture', dumpFilename: 'fixture.sql', timeoutSeconds: 30, maxDumpBytes: 1024, includeRoutines: false, includeEvents: false } };
		await f.service.enqueueBackup('backup-01'); expect(f.jobs.enqueue).not.toHaveBeenCalled();
	});
	it('shutdown cancels and waits for source admission before resolving', async () => {
		const f = fixture(); let admitted: (() => void) | undefined;
		const started = new Promise<void>(resolve => { admitted = resolve; });
		f.executor.inspectSource.mockImplementation(async (_source: unknown, signal: AbortSignal) => {
			admitted!();
			await new Promise<void>(resolve => signal.addEventListener('abort', () => resolve(), { once: true }));
			throw new ManagedReplicationError('cancelled');
		});
		const admission = f.service.enqueueBackup('backup-01'); await started;
		await f.service.shutdown(); await admission;
		expect(f.jobs.enqueue).not.toHaveBeenCalled();
		await f.service.enqueueBackup('backup-01'); expect(f.executor.inspectSource).toHaveBeenCalledTimes(1);
	});
});
