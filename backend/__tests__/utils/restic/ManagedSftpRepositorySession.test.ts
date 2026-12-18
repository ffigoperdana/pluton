import { EventEmitter } from 'events';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';
import { spawn } from 'child_process';
import { PassThrough, Writable } from 'stream';
import { killProcessTree } from '../../../src/utils/processTree';
import { processManager } from '../../../src/managers/ProcessManager';
import { getBinaryPath } from '../../../src/utils/binaryPathResolver';
import {
	ManagedSftpRepositorySession,
	METADATA_STREAM_LIMITS,
} from '../../../src/utils/restic/ManagedSftpRepositorySession';

jest.mock('child_process');
jest.mock('../../../src/utils/binaryPathResolver');
jest.mock('../../../src/utils/processTree', () => ({ killProcessTree: jest.fn() }));

const access = {
	options: {
		host: '192.0.2.10',
		user: 'fixture-user',
		pass: 'synthetic-sftp-password',
		port: '22',
	},
	repositoryPath: 'application',
	password: 'synthetic-repository-password',
};
const id = 'a'.repeat(64);
const snapshot = {
	id,
	tags: ['pluton-plan-plan-01', 'pluton-backup-backup-01'],
	paths: ['/srv/example-app'],
};
const node = {
	struct_type: 'node',
	path: '/srv/example-app/index.txt',
	name: 'index.txt',
	type: 'file',
	size: 7,
	mtime: '2026-01-01T00:00:00Z',
	mode: 420,
};

describe('ManagedSftpRepositorySession credential/operation boundary', () => {
	let responses: Array<{
		stdout?: string | Buffer;
		stderr?: string;
		code?: number;
		error?: boolean;
		held?: boolean;
	}>;
	let children: any[];
	it('keeps the watchdog armed for a final pending write smaller than the high water mark', async () => {
		responses.push({ stdout: 'last' });
		const original = global.setTimeout;
		let expire: (() => void) | undefined;
		const timer = jest.spyOn(global, 'setTimeout').mockImplementation(((
			callback: any,
			ms: number,
			...args: any[]
		) => {
			if (ms === 10 * 60_000) expire = () => callback(...args);
			return original(callback, ms, ...args);
		}) as any);
		let writing!: () => void;
		let release!: () => void;
		const began = new Promise<void>(resolve => {
			writing = resolve;
		});
		const destination = new Writable({
			highWaterMark: 1024,
			write(_chunk, _encoding, done) {
				release = done;
				writing();
			},
		});
		const work = new ManagedSftpRepositorySession().withSession(access, session =>
			session.archive(id, destination)
		);
		const result = work.then(
			() => 'resolved',
			error => error
		);
		try {
			await began;
			await new Promise<void>(resolve => setImmediate(resolve));
			await new Promise<void>(resolve => setImmediate(resolve));
			expect(destination.writableNeedDrain).toBe(false);
			expire!();
			expect(await result).toMatchObject({
				code: 'timeout',
				diagnostic: { timeoutCategory: 'archive-consumer-idle' },
			});
			expect(killProcessTree).not.toHaveBeenCalled();
		} finally {
			timer.mockRestore();
			release?.();
			destination.destroy();
			await result;
		}
	});
	it('bounds archive startup separately from transfer inactivity and cleans credentials on first-byte timeout', async () => {
		responses.push({ held: true });
		const original = global.setTimeout;
		let expire: (() => void) | undefined;
		const timer = jest.spyOn(global, 'setTimeout').mockImplementation(((
			callback: any,
			ms: number,
			...args: any[]
		) => {
			if (ms === 15_000) expire = () => callback(...args);
			return original(callback, ms, ...args);
		}) as any);
		const destination = new Writable({
			write(_chunk, _encoding, done) {
				done();
			},
		});
		try {
			const work = new ManagedSftpRepositorySession().withSession(access, session =>
				session.archive(id, destination)
			);
			const failed = expect(work).rejects.toMatchObject({
				code: 'timeout',
				diagnostic: {
					operation: 'archive-readback',
					timeoutCategory: 'archive-first-output',
					elapsedMs: expect.any(Number),
				},
			});
			while (!expire) await new Promise<void>(resolve => setImmediate(resolve));
			expire();
			await failed;
			expect(killProcessTree).toHaveBeenCalledWith(children[1], 'SIGKILL');
			await expect(
				fs.stat((spawn as jest.Mock).mock.calls[1][2].env.RCLONE_CONFIG)
			).rejects.toMatchObject({ code: 'ENOENT' });
		} finally {
			timer.mockRestore();
			destination.destroy();
		}
	});
	it('distinguishes an idle native output stream after its first byte', async () => {
		responses.push({ stdout: 'partial archive', held: true });
		const original = global.setTimeout;
		let expire: (() => void) | undefined;
		const timer = jest.spyOn(global, 'setTimeout').mockImplementation(((
			callback: any,
			ms: number,
			...args: any[]
		) => {
			if (ms === 10 * 60_000) expire = () => callback(...args);
			return original(callback, ms, ...args);
		}) as any);
		const destination = new Writable({
			write(_chunk, _encoding, done) {
				done();
			},
		});
		try {
			const work = new ManagedSftpRepositorySession().withSession(access, session =>
				session.archive(id, destination)
			);
			const failure = expect(work).rejects.toMatchObject({
				code: 'timeout',
				diagnostic: {
					operation: 'archive-readback',
					timeoutCategory: 'archive-output-idle',
					elapsedMs: expect.any(Number),
				},
			});
			while (!expire) await new Promise<void>(resolve => setImmediate(resolve));
			expire();
			await failure;
			expect(killProcessTree).toHaveBeenCalledWith(children[1], 'SIGKILL');
			await expect(
				fs.stat((spawn as jest.Mock).mock.calls[1][2].env.RCLONE_CONFIG)
			).rejects.toMatchObject({ code: 'ENOENT' });
		} finally {
			timer.mockRestore();
			destination.destroy();
		}
	});
	it('reports a Restic backend retry loop after output instead of a silent idle stream', async () => {
		responses.push({ stdout: 'partial archive', held: true });
		const original = global.setTimeout;
		let expire: (() => void) | undefined;
		const timer = jest.spyOn(global, 'setTimeout').mockImplementation(((
			callback: any,
			ms: number,
			...args: any[]
		) => {
			if (ms === 10 * 60_000) expire = () => callback(...args);
			return original(callback, ms, ...args);
		}) as any);
		const destination = new Writable({
			write(_chunk, _encoding, done) {
				done();
			},
		});
		try {
			const work = new ManagedSftpRepositorySession().withSession(access, session =>
				session.archive(id, destination)
			);
			const failure = work.then(
				() => undefined,
				error => error
			);
			while (!expire) await new Promise<void>(resolve => setImmediate(resolve));
			await new Promise<void>(resolve => setImmediate(resolve));
			children[1].stderr.emit(
				'data',
				Buffer.from(
					// The fixture's provider text above has no newline; Restic always ends its lines.
					`\nLoad(<data/00e0e0ca8b>, 13960, 2605056) returned error, retrying after 1.5s: Get "https://tenant.example.internal/bucket-01?sig=${access.password}": unexpected EOF\n` +
						"rclone: 2026/11/12 01:02:03 ERROR : data/00/00e0e0ca8b: Didn't finish writing GET request (wrote 2875/13960 bytes): stream error\n"
				)
			);
			expire();
			const error = await failure;
			expect(error).toMatchObject({
				code: 'timeout',
				diagnostic: {
					operation: 'archive-readback',
					timeoutCategory: 'archive-backend-retrying',
					archive: {
						processAtStop: 'running',
						backendRetries: {
							retryCount: 1,
							serverErrorCount: 1,
							loads: [
								{
									objectType: 'data',
									packPrefix: '00e0e0ca8b',
									length: 13960,
									offset: 2605056,
									attempts: 1,
									lastErrorClass: 'unexpected-eof',
								},
							],
							lastServedBytes: 2875,
							lastExpectedBytes: 13960,
						},
					},
				},
			});
			const serialized = JSON.stringify(error.diagnostic);
			for (const value of [access.password, access.options.pass, 'tenant.example.internal', 'bucket-01', 'raw provider'])
				expect(serialized).not.toContain(value);
		} finally {
			timer.mockRestore();
			destination.destroy();
		}
	});
	beforeEach(() => {
		jest.clearAllMocks();
		responses = [{ stdout: 'Obscured_synthetic-value\n', code: 0 }];
		children = [];
		(killProcessTree as jest.Mock).mockImplementation(child => {
			setImmediate(() => {
				child.stdout.end();
				child.emit('close', null);
			});
		});
		(getBinaryPath as jest.Mock).mockImplementation(name =>
			path.resolve('synthetic-tools', process.platform === 'win32' ? `${name}.exe` : name)
		);
		(spawn as jest.Mock).mockImplementation(() => {
			const response = responses.shift() || { stdout: '', code: 0 };
			const child = Object.assign(new EventEmitter(), {
				stdout: new PassThrough(),
				stderr: new EventEmitter(),
				stdin: Object.assign(new EventEmitter(), { end: jest.fn() }),
				kill: jest.fn(),
			});
			children.push(child);
			setImmediate(() => {
				child.stderr.emit(
					'data',
					Buffer.from(
						`${access.options.pass} ${access.password} raw provider config ${response.stderr || ''}`
					)
				);
				if (response.error) child.emit('error', new Error(`${access.password} spawn failed`));
				if (response.stdout) child.stdout.write(response.stdout);
				if (!response.held) {
					child.stdout.end();
					child.emit('close', response.code ?? 0);
				}
			});
			return child;
		});
	});

	it('probes only the exact repository root with bounded read-only rclone arguments and discards names', async () => {
		responses.push({ stdout: 'config\n' });
		await new ManagedSftpRepositorySession().withSession(access, async session => {
			await expect(session.probe!()).resolves.toBeUndefined();
		});
		expect((spawn as jest.Mock).mock.calls[1][1]).toEqual([
			'lsf',
			'pluton:' + access.repositoryPath,
			'--max-depth',
			'1',
			'--files-only',
			'--retries',
			'1',
			'--low-level-retries',
			'1',
			'--timeout',
			'10s',
			'--contimeout',
			'5s',
		]);
	});
	it.each([
		['dial tcp 192.0.2.10:443: i/o timeout', 'connection-timeout'],
		['read tcp 192.0.2.10:443: i/o timeout', 'repository-io-timeout'],
	])(
		'records closed transport categories without returning provider data',
		async (stderr, timeoutCategory) => {
			responses.push({ code: 1, stderr });
			const error = await new ManagedSftpRepositorySession()
				.withSession(access, session => session.probe!())
				.catch(error => error);
			expect(error).toMatchObject({
				code: 'network-unavailable',
				diagnostic: {
					operation: 'connection-probe',
					timeoutCategory,
					elapsedMs: expect.any(Number),
				},
			});
			expect(JSON.stringify(error)).not.toContain(stderr);
			expect(JSON.stringify(error)).not.toContain(access.password);
		}
	);
	it('records a metadata command aborted by its caller deadline', async () => {
		responses.push({ held: true });
		const controller = new AbortController();
		const work = new ManagedSftpRepositorySession().withSession(
			access,
			session => session.snapshot(id),
			controller.signal
		);
		const failed = expect(work).rejects.toMatchObject({
			code: 'timeout',
			diagnostic: {
				operation: 'snapshot-metadata',
				timeoutCategory: 'caller-deadline',
				elapsedMs: expect.any(Number),
			},
		});
		while (children.length < 2) await new Promise<void>(resolve => setImmediate(resolve));
		controller.abort(new DOMException('Synthetic deadline', 'TimeoutError'));
		await failed;
	});
	it('keeps authentication failure ineligible when a deadline abort races a held request', async () => {
		responses.push({ held: true });
		const controller = new AbortController();
		const request = new ManagedSftpRepositorySession().withSession(
			access,
			session => session.snapshot(id),
			controller.signal
		);
		const rejected = expect(request).rejects.toMatchObject({ code: 'authentication-denied' });
		while (children.length < 2) await new Promise<void>(resolve => setImmediate(resolve));
		children[1].stderr.emit('data', Buffer.from('AccessDenied synthetic fixture failure'));
		controller.abort(new DOMException('Synthetic deadline', 'TimeoutError'));
		await rejected;
	});

	it('uses private config 0600/directory 0700, obscures plaintext on stdin and cleans after browse', async () => {
		responses.push(
			{ stdout: JSON.stringify([snapshot]) },
			{
				stdout: `${JSON.stringify({ struct_type: 'snapshot', ...snapshot })}\n${JSON.stringify(node)}\n`,
			}
		);
		let configPath = '';
		const provider = new ManagedSftpRepositorySession();
		const files = await provider.withSession(access, async session => {
			await expect(session.snapshot(id)).resolves.toEqual(snapshot);
			configPath = (spawn as jest.Mock).mock.calls[1][2].env.RCLONE_CONFIG;
			const content = await fs.readFile(configPath, 'utf8');
			expect(content).toContain('[pluton]\ntype = sftp\n');
			expect(content).toContain('pass = Obscured_synthetic-value');
			expect(content).not.toContain(access.options.pass);
			expect(content).not.toContain(access.password);
			if (process.platform !== 'win32') {
				expect((await fs.stat(configPath)).mode & 0o777).toBe(0o600);
				expect((await fs.stat(path.dirname(configPath))).mode & 0o777).toBe(0o700);
			}
			return session.files(id);
		});
		expect(files).toEqual([node]);
		expect(children[0].stdin.end).toHaveBeenCalledWith(`${access.options.pass}\n`);
		expect((spawn as jest.Mock).mock.calls[0][1]).toEqual(['obscure', '-']);
		for (const [binary, args, options] of (spawn as jest.Mock).mock.calls) {
			expect(path.isAbsolute(binary)).toBe(true);
			expect(options.shell).toBe(false);
			expect(args.join(' ')).not.toContain(access.password);
			expect(args.join(' ')).not.toContain(access.options.pass);
		}
		const args = (spawn as jest.Mock).mock.calls[1][1];
		expect(args).toEqual(
			expect.arrayContaining([
				'--no-lock',
				'--no-cache',
				'--json',
				'--repo',
				'rclone:pluton:application',
				'snapshots',
				id,
			])
		);
		const env = (spawn as jest.Mock).mock.calls[1][2].env;
		expect(env.RESTIC_PASSWORD).toBe(access.password);
		expect(env).not.toHaveProperty('ENCRYPTION_KEY');
		expect(env).not.toHaveProperty('SECRET');
		await expect(fs.stat(configPath)).rejects.toMatchObject({ code: 'ENOENT' });
		await expect(fs.stat(path.dirname(configPath))).rejects.toMatchObject({ code: 'ENOENT' });
	});

	it('exposes only fixed read/staging-write operations and never repo mutation/locks', async () => {
		responses.push({
			stdout: JSON.stringify({ message_type: 'summary', files_restored: 1, bytes_restored: 7 }),
		});
		await new ManagedSftpRepositorySession().withSession(access, async session => {
			expect(Object.keys(session).sort()).toEqual([
				'archive',
				'diff',
				'dump',
				'files',
				'identity',
				'probe',
				'restore',
				'snapshot',
				'streamFiles',
			]);
			await expect(
				session.restore(id, ['/srv/example-app/index.txt'], path.resolve('synthetic-staging'))
			).resolves.toEqual({ files_restored: 1, bytes_restored: 7 });
		});
		const args = (spawn as jest.Mock).mock.calls[1][1];
		expect(args).toEqual(
			expect.arrayContaining([
				'restore',
				id,
				'--overwrite',
				'never',
				'--include',
				'/srv/example-app/index.txt',
			])
		);
		expect(args).not.toEqual(
			expect.arrayContaining(['init', 'backup', 'forget', 'prune', 'unlock', 'repair', '--delete'])
		);
	});
	it('leaves exact paths out of a full restore and never combines include with exclude', async () => {
		responses.push({
			stdout: JSON.stringify({ message_type: 'summary', files_restored: 1, bytes_restored: 7 }),
		});
		const skipped = ['/srv/example-app/public/storage', '/srv/example-app/link with space'];
		await new ManagedSftpRepositorySession().withSession(access, async session => {
			await expect(
				session.restore(id, [], path.resolve('synthetic-staging'), skipped)
			).resolves.toEqual({ files_restored: 1, bytes_restored: 7 });
			// Restic refuses both together; the session refuses before running it.
			await expect(
				session.restore(
					id,
					['/srv/example-app/index.txt'],
					path.resolve('synthetic-staging'),
					skipped
				)
			).rejects.toMatchObject({ statusCode: 400 });
		});
		const restores = (spawn as jest.Mock).mock.calls.filter(call => call[1].includes('restore'));
		expect(restores).toHaveLength(1);
		const args: string[] = restores[0][1];
		expect(args.slice(args.indexOf('restore'))).toEqual([
			'restore',
			id,
			'--target',
			path.resolve('synthetic-staging'),
			'--overwrite',
			'never',
			'--exclude',
			skipped[0],
			'--exclude',
			skipped[1],
		]);
		expect(args).not.toContain('--include');
	});
	it('compares only two full exact identities with bounded metadata and mandatory no-lock flags', async () => {
		const previous = 'b'.repeat(64),
			records: any[] = [];
		responses.push({
			stdout:
				JSON.stringify({ message_type: 'change', path: '/srv/example-app/', modifier: 'U' }) +
				'\n' +
				JSON.stringify({
					message_type: 'statistics',
					source_snapshot: previous,
					target_snapshot: id,
				}) +
				'\n',
		});
		await new ManagedSftpRepositorySession().withSession(access, async session => {
			await session.diff!(previous, id, record => records.push(record));
		});
		const args = (spawn as jest.Mock).mock.calls[1][1];
		expect(args).toEqual(
			expect.arrayContaining([
				'--no-lock',
				'--no-cache',
				'--json',
				'diff',
				'--metadata',
				previous,
				id,
			])
		);
		expect(args).not.toEqual(
			expect.arrayContaining(['latest', 'init', 'backup', 'forget', 'prune', 'unlock', 'repair'])
		);
		expect(records).toHaveLength(2);
	});
	it('uses the binding metadata cache for every read when one is configured, and --no-cache otherwise', async () => {
		const cacheDirectory = path.resolve('synthetic-cache', 'b'.repeat(64));
		const directory = jest.fn().mockResolvedValue(cacheDirectory);
		responses.push(
			{ stdout: JSON.stringify([snapshot]) },
			{
				stdout: `${JSON.stringify({ struct_type: 'snapshot', ...snapshot })}\n${JSON.stringify(node)}\n`,
			},
			{ stdout: 'tar' }
		);
		const sink = new Writable({
			write(_chunk, _encoding, done) {
				done();
			},
		});
		await new ManagedSftpRepositorySession({ metadataCache: { directory } }).withSession(
			access,
			async session => {
				await session.snapshot(id);
				await session.streamFiles(id, () => undefined);
				await session.dump!(id, '/srv/example-app/index.txt', sink);
			}
		);
		expect(directory).toHaveBeenCalledTimes(1);
		expect(directory).toHaveBeenCalledWith(access);
		for (const call of (spawn as jest.Mock).mock.calls.slice(1)) {
			const args: string[] = call[1];
			expect(args).not.toContain('--no-cache');
			expect(args.slice(args.indexOf('--cache-dir'), args.indexOf('--cache-dir') + 2)).toEqual([
				'--cache-dir',
				cacheDirectory,
			]);
			expect(args).toContain('--no-lock');
		}

		jest.clearAllMocks();
		responses = [{ stdout: 'Obscured_synthetic-value\n', code: 0 }, { stdout: JSON.stringify([snapshot]) }];
		directory.mockResolvedValue(undefined);
		await new ManagedSftpRepositorySession({ metadataCache: { directory } }).withSession(
			access,
			session => session.snapshot(id)
		);
		const args: string[] = (spawn as jest.Mock).mock.calls[1][1];
		expect(args).toEqual(expect.arrayContaining(['--no-lock', '--no-cache']));
		expect(args).not.toContain('--cache-dir');
	});
	it.each([
		'not-json\n',
		`${JSON.stringify(node)}\n`,
		`${JSON.stringify({ struct_type: 'snapshot', ...snapshot, id: 'b'.repeat(64) })}\n`,
		`${JSON.stringify({ struct_type: 'snapshot', ...snapshot })}\n${JSON.stringify({ ...node, size: undefined })}\n`,
		`${JSON.stringify({ struct_type: 'snapshot', ...snapshot })}\n${JSON.stringify({ ...node, type: 'unknown' })}\n`,
		`${JSON.stringify({ struct_type: 'snapshot', ...snapshot })}\n${JSON.stringify({ ...node, message_type: 'snapshot' })}\n`,
		`${JSON.stringify({ struct_type: 'snapshot', ...snapshot })}\n${JSON.stringify(node)}`,
	])(
		'rejects malformed, incomplete or mismatched metadata before reporting success',
		async stdout => {
			responses.push({ stdout });
			await expect(
				new ManagedSftpRepositorySession().withSession(access, session =>
					session.streamFiles(id, () => undefined)
				)
			).rejects.toMatchObject({ code: 'invalid-output' });
			const config = (spawn as jest.Mock).mock.calls[1][2].env.RCLONE_CONFIG;
			await expect(fs.stat(config)).rejects.toMatchObject({ code: 'ENOENT' });
		}
	);
	it('does not accept valid partial records from a failed listing process', async () => {
		responses.push({
			stdout: `${JSON.stringify({ struct_type: 'snapshot', ...snapshot })}\n${JSON.stringify(node)}\n`,
			code: 1,
		});
		await expect(
			new ManagedSftpRepositorySession().withSession(access, session =>
				session.streamFiles(id, () => undefined)
			)
		).rejects.toMatchObject({ code: 'execution-failed' });
	});
	it.each([
		[{ size: undefined }, 'invalid-size'],
		[{ size: -1 }, 'invalid-size'],
		[{ mtime: 'not-a-timestamp' }, 'invalid-timestamp'],
		[{ type: 'unknown' }, 'metadata-schema-invalid'],
	] as const)(
		'classifies schema rejection without exposing raw records',
		async (change, reason) => {
			responses.push({
				stdout: `${JSON.stringify({ struct_type: 'snapshot', ...snapshot })}\n${JSON.stringify({ ...node, ...change })}\n`,
			});
			await expect(
				new ManagedSftpRepositorySession().withSession(access, session =>
					session.streamFiles(id, () => undefined)
				)
			).rejects.toMatchObject({ code: 'invalid-output', reason });
		}
	);
	it('cancels a metadata process tree and cleans credentials after close', async () => {
		responses.push({ held: true });
		const controller = new AbortController();
		const transfer = new ManagedSftpRepositorySession().withSession(
			access,
			session => session.streamFiles(id, () => undefined),
			controller.signal
		);
		const failure = expect(transfer).rejects.toMatchObject({ code: 'cancelled' });
		while (children.length < 2) await new Promise<void>(resolve => setImmediate(resolve));
		controller.abort();
		await failure;
		expect(killProcessTree).toHaveBeenCalledWith(children[1], 'SIGKILL');
		await expect(
			fs.stat((spawn as jest.Mock).mock.calls[1][2].env.RCLONE_CONFIG)
		).rejects.toMatchObject({ code: 'ENOENT' });
	});
	it('stops a listing that writes no record for a whole idle window, never one that keeps listing', async () => {
		responses.push({ held: true });
		const original = setTimeout;
		const windows: Array<() => void> = [];
		const timer = jest.spyOn(global, 'setTimeout').mockImplementation(((
			callback: any,
			ms: number,
			...args: any[]
		) => {
			if (ms === METADATA_STREAM_LIMITS.idleMs) windows.push(callback);
			return original(callback, ms, ...args);
		}) as any);
		const listed: unknown[] = [];
		try {
			const transfer = new ManagedSftpRepositorySession().withSession(access, session =>
				session.streamFiles(id, entry => {
					listed.push(entry);
				})
			);
			const failed = expect(transfer).rejects.toMatchObject({
				code: 'timeout',
				diagnostic: { operation: 'snapshot-index', timeoutCategory: 'metadata-stream-idle' },
			});
			while (!windows.length) await new Promise<void>(resolve => setImmediate(resolve));
			children[1].stdout.write(
				`${JSON.stringify({ struct_type: 'snapshot', ...snapshot })}\n${JSON.stringify(node)}\n`
			);
			while (listed.length < 1) await new Promise<void>(resolve => setImmediate(resolve));
			// Records arrived in the first window: the listing continues and a new window starts.
			windows[0]();
			expect(killProcessTree).not.toHaveBeenCalled();
			expect(windows).toHaveLength(2);
			// Nothing in the second window: stalled.
			windows[1]();
			await failed;
			expect(killProcessTree).toHaveBeenCalledWith(children[1], 'SIGKILL');
			await expect(
				fs.stat((spawn as jest.Mock).mock.calls[1][2].env.RCLONE_CONFIG)
			).rejects.toMatchObject({ code: 'ENOENT' });
		} finally {
			timer.mockRestore();
		}
	});
	it('times out listing construction and cleans credentials after the process tree closes', async () => {
		responses.push({ held: true });
		const original = setTimeout;
		let timeout: (() => void) | undefined;
		const timer = jest.spyOn(global, 'setTimeout').mockImplementation(((
			callback: any,
			ms: number,
			...args: any[]
		) => {
			if (ms === METADATA_STREAM_LIMITS.deadlineMs) timeout = callback;
			return original(callback, ms, ...args);
		}) as any);
		try {
			const transfer = new ManagedSftpRepositorySession().withSession(access, session =>
				session.streamFiles(id, () => undefined)
			);
			const failed = expect(transfer).rejects.toMatchObject({
				code: 'timeout',
				diagnostic: { operation: 'snapshot-index', timeoutCategory: 'metadata-stream-deadline' },
			});
			while (!timeout) await new Promise<void>(resolve => setImmediate(resolve));
			timeout();
			await failed;
			expect(killProcessTree).toHaveBeenCalledWith(children[1], 'SIGKILL');
			await expect(
				fs.stat((spawn as jest.Mock).mock.calls[1][2].env.RCLONE_CONFIG)
			).rejects.toMatchObject({ code: 'ENOENT' });
		} finally {
			timer.mockRestore();
		}
	});
	it('bounds concurrent repository sessions before spawning more processes', async () => {
		let release!: () => void;
		const gate = new Promise<void>(resolve => {
			release = resolve;
		});
		responses.push({ stdout: 'Obscured_synthetic-value\n' });
		const provider = new ManagedSftpRepositorySession();
		const a = provider.withSession(access, async () => {
			await gate;
		});
		const b = provider.withSession(access, async () => {
			await gate;
		});
		await expect(provider.withSession(access, async () => undefined)).rejects.toMatchObject({
			code: 'repository-busy',
			statusCode: 429,
		});
		release();
		await Promise.all([a, b]);
		expect(spawn).toHaveBeenCalledTimes(2);
	});
	function sink() {
		const chunks: Buffer[] = [];
		const destination = new Writable({
			write(chunk, _, done) {
				chunks.push(chunk);
				done();
			},
		});
		return { destination, chunks };
	}
	it('streams binary TAR of the exact snapshot using a fixed read-only dump, then removes credentials', async () => {
		const bytes = Buffer.from([0, 255, 128, 1, 0, 65]);
		responses.push({ stdout: bytes });
		const { destination, chunks } = sink();
		await new ManagedSftpRepositorySession().withSession(access, session =>
			session.archive(id, destination)
		);
		expect(Buffer.concat(chunks)).toEqual(bytes);
		expect(destination.writableEnded).toBe(false); // caller ends HTTP after exit/cleanup
		const [, args, options] = (spawn as jest.Mock).mock.calls[1];
		expect(args.slice(-5)).toEqual(['dump', '--archive', 'tar', id, '/']);
		expect(args).toEqual(
			expect.arrayContaining(['--no-lock', '--no-cache', 'rclone:pluton:application'])
		);
		for (const forbidden of [
			'--json',
			'latest',
			'init',
			'backup',
			'forget',
			'prune',
			'unlock',
			'restore',
		])
			expect(args).not.toContain(forbidden);
		expect(options.shell).toBe(false);
		expect(options.env.RESTIC_PASSWORD).toBe(access.password);
		expect(args.join(' ')).not.toMatch(/synthetic-.*password/);
		await expect(fs.stat(path.dirname(options.env.RCLONE_CONFIG))).rejects.toMatchObject({
			code: 'ENOENT',
		});
		destination.end();
	});
	it('streams only the exact canonical selected path with fixed read-only dump arguments', async () => {
		responses.push({ stdout: Buffer.from('selected') });
		const { destination, chunks } = sink();
		await new ManagedSftpRepositorySession().withSession(access, session =>
			session.dump!(id, '/srv/example-app/a %2e%2e.txt', destination)
		);
		expect(Buffer.concat(chunks).toString()).toBe('selected');
		const args = (spawn as jest.Mock).mock.calls[1][1];
		expect(args.slice(-5)).toEqual([
			'dump',
			'--archive',
			'tar',
			id,
			'/srv/example-app/a %2e%2e.txt',
		]);
		expect(args).toEqual(expect.arrayContaining(['--no-lock', '--no-cache']));
		expect(args).not.toContain('--json');
		destination.end();
	});
	it.each(['/srv/../escape', '//srv/app', '/srv/app\\\\escape'])(
		'refuses unsafe selected dump path %s before a Restic process',
		async selected => {
			const { destination } = sink();
			await expect(
				new ManagedSftpRepositorySession().withSession(access, session =>
					session.dump!(id, selected, destination)
				)
			).rejects.toBeDefined();
			expect((spawn as jest.Mock).mock.calls).toHaveLength(1); // credential obscuring only
			destination.end();
		}
	);
	it.each([
		[1, 'archive-failed'],
		[12, 'wrong-password'],
		[10, 'repository-unavailable'],
	])('sanitizes archive exit %s and cleans after process close', async (code, category) => {
		responses.push({ code: Number(code) });
		const { destination } = sink();
		await expect(
			new ManagedSftpRepositorySession().withSession(access, session =>
				session.archive(id, destination)
			)
		).rejects.toMatchObject({
			code: category,
			message: `Managed repository access failed (${category}).`,
		});
		const configPath = (spawn as jest.Mock).mock.calls[1][2].env.RCLONE_CONFIG;
		await expect(fs.stat(configPath)).rejects.toMatchObject({ code: 'ENOENT' });
		expect(killProcessTree).not.toHaveBeenCalled(); // never kill an already-reaped/reused PID
		destination.destroy();
	});
	it('honors backpressure without buffering a large archive or applying the JSON output cap', async () => {
		responses.push({ held: true });
		let release: (() => void) | undefined;
		let received = 0;
		const destination = new Writable({
			highWaterMark: 1024,
			write(chunk, _, done) {
				received += chunk.length;
				if (!release) release = done;
				else done();
			},
		});
		let completed = false;
		const transfer = new ManagedSftpRepositorySession()
			.withSession(access, session => session.archive(id, destination))
			.then(() => {
				completed = true;
			});
		while (children.length < 2) await new Promise<void>(resolve => setImmediate(resolve));
		const child = children[1];
		child.stdout.write(Buffer.alloc(64 * 1024));
		await new Promise<void>(resolve => setImmediate(resolve));
		expect(completed).toBe(false);
		expect(child.stdout.isPaused()).toBe(true);
		const configPath = (spawn as jest.Mock).mock.calls[1][2].env.RCLONE_CONFIG;
		await expect(fs.stat(configPath)).resolves.toBeDefined();
		release!();
		// Stream beyond the 32 MiB metadata limit, respecting producer backpressure.
		for (let i = 0; i < 520; i++) {
			if (!child.stdout.write(Buffer.alloc(64 * 1024)))
				await new Promise<void>(resolve => child.stdout.once('drain', resolve));
		}
		child.stdout.end();
		child.emit('close', 0);
		await transfer;
		expect(received).toBe(521 * 64 * 1024);
		await expect(fs.stat(configPath)).rejects.toMatchObject({ code: 'ENOENT' });
		destination.end();
	});
	it.each(['abort', 'disconnect'])(
		'kills the process tree and cleans config on %s during streaming',
		async mode => {
			responses.push({ stdout: 'partial-tar', held: true });
			const controller = new AbortController();
			const { destination } = sink();
			const untrack = jest.spyOn(processManager, 'untrackProcess');
			const transfer = new ManagedSftpRepositorySession().withSession(
				access,
				session => session.archive(id, destination),
				controller.signal
			);
			const assertion = expect(transfer).rejects.toMatchObject({
				code: mode === 'abort' ? 'cancelled' : 'stream-interrupted',
			});
			while (children.length < 2) await new Promise<void>(resolve => setImmediate(resolve));
			const configPath = (spawn as jest.Mock).mock.calls[1][2].env.RCLONE_CONFIG;
			if (mode === 'abort') controller.abort();
			else destination.destroy(new Error(`${access.password} disconnect`));
			await assertion;
			expect(killProcessTree).toHaveBeenCalledWith(children[1], 'SIGKILL');
			expect(untrack).toHaveBeenCalledWith(expect.stringMatching(/^managed-download-/));
			await expect(fs.stat(path.dirname(configPath))).rejects.toMatchObject({ code: 'ENOENT' });
			untrack.mockRestore();
		}
	);
	it('sanitizes archive spawn errors and refuses non-full selectors before dump', async () => {
		responses.push({ error: true });
		const { destination } = sink();
		await expect(
			new ManagedSftpRepositorySession().withSession(access, session =>
				session.archive(id, destination)
			)
		).rejects.toMatchObject({ code: 'execution-failed' });
		const configPath = (spawn as jest.Mock).mock.calls[1][2].env.RCLONE_CONFIG;
		await expect(fs.stat(configPath)).rejects.toMatchObject({ code: 'ENOENT' });
		responses.push({ stdout: 'Obscured_synthetic-value' });
		await expect(
			new ManagedSftpRepositorySession().withSession(access, session =>
				session.archive('latest', destination)
			)
		).rejects.toMatchObject({ code: 'configuration-invalid' });
		expect(spawn).toHaveBeenCalledTimes(3);
		destination.destroy();
	});
	it.each(['cancelled', 'timeout'])(
		'releases a blocked consumer after stdout EOF on %s, without killing a reaped PID',
		async category => {
			responses.push({ stdout: Buffer.alloc(64 * 1024) });
			const originalTimer = global.setTimeout;
			let idle: (() => void) | undefined;
			const timerSpy = jest.spyOn(global, 'setTimeout').mockImplementation(((
				callback: (...args: any[]) => void,
				delay?: number,
				...args: any[]
			) => {
				if (delay === 10 * 60_000) {
					idle = () => callback(...args);
					return { unref: jest.fn() } as any;
				}
				return originalTimer(callback, delay, ...args);
			}) as any);
			const controller = new AbortController();
			let consuming: () => void;
			const started = new Promise<void>(resolve => {
				consuming = resolve;
			});
			const destination = new Writable({
				highWaterMark: 1,
				write(_chunk, _encoding, _done) {
					consuming();
				},
			});
			try {
				const download = new ManagedSftpRepositorySession().withSession(
					access,
					session => session.archive(id, destination),
					controller.signal
				);
				const assertion = expect(download).rejects.toMatchObject({
					code: category,
					diagnostic: {
						operation: 'archive-readback',
						timeoutCategory: category === 'timeout' ? 'archive-consumer-idle' : undefined,
					},
				});
				await started;
				await new Promise<void>(resolve => setImmediate(resolve)); // mock process has closed
				if (category === 'cancelled') controller.abort();
				else idle!();
				await assertion;
				expect(destination.destroyed).toBe(true);
				expect(killProcessTree).not.toHaveBeenCalled();
				await expect(
					fs.stat((spawn as jest.Mock).mock.calls[1][2].env.RCLONE_CONFIG)
				).rejects.toMatchObject({ code: 'ENOENT' });
			} finally {
				timerSpy.mockRestore();
				destination.destroy();
			}
		}
	);
	it.each([
		['auth/transport', 1, 'execution-failed'],
		['password', 12, 'wrong-password'],
		['unavailable', 10, 'repository-unavailable'],
	])('sanitizes %s failure and cleans config', async (_, code, category) => {
		responses.push({ code: Number(code) });
		let configPath = '';
		await expect(
			new ManagedSftpRepositorySession().withSession(access, async session => {
				try {
					return await session.files(id);
				} finally {
					configPath = (spawn as jest.Mock).mock.calls[1][2].env.RCLONE_CONFIG;
				}
			})
		).rejects.toMatchObject({
			code: category,
			message: `Managed repository access failed (${category}).`,
		});
		await expect(fs.stat(configPath)).rejects.toMatchObject({ code: 'ENOENT' });
	});
	it('cleans configuration after callback throws and does not expose raw exception', async () => {
		responses.push({ stdout: JSON.stringify([snapshot]) });
		let configPath = '';
		await expect(
			new ManagedSftpRepositorySession().withSession(access, async session => {
				await session.snapshot(id);
				configPath = (spawn as jest.Mock).mock.calls[1][2].env.RCLONE_CONFIG;
				throw new Error(`${access.password} ${access.options.pass}`);
			})
		).rejects.toMatchObject({ code: 'credentials-unavailable' });
		await expect(fs.stat(path.dirname(configPath))).rejects.toMatchObject({ code: 'ENOENT' });
	});
	it.each(['latest', 'aaaaaaaa', '../snapshot'])(
		'refuses malformed/ambiguous snapshot selector %s before Restic',
		async invalid => {
			await expect(
				new ManagedSftpRepositorySession().withSession(access, session => session.snapshot(invalid))
			).rejects.toMatchObject({ code: 'configuration-invalid' });
			expect(spawn).toHaveBeenCalledTimes(1); // password obscure only
		}
	);
	it('refuses a different or ambiguous returned snapshot', async () => {
		responses.push({ stdout: JSON.stringify([{ ...snapshot, id: 'b'.repeat(64) }]) });
		await expect(
			new ManagedSftpRepositorySession().withSession(access, session => session.snapshot(id))
		).rejects.toMatchObject({ statusCode: 404 });
	});
	it('refuses malformed Restic output without returning raw fields', async () => {
		responses.push({ stdout: JSON.stringify({ password: access.password }) });
		await expect(
			new ManagedSftpRepositorySession().withSession(access, session => session.snapshot(id))
		).rejects.toMatchObject({ code: 'invalid-output' });
	});
	it.each([
		{ options: { ...access.options, ssh: 'arbitrary-command' } },
		{ options: { ...access.options, pass: 'synthetic\ninjection = true' } },
		{ repositoryPath: '../outside' },
		{ repositoryPath: 'application\ncommand' },
	])('refuses arbitrary SFTP/config/path options %p', async invalid => {
		await expect(
			new ManagedSftpRepositorySession().withSession({ ...access, ...invalid }, session =>
				session.snapshot(id)
			)
		).rejects.toMatchObject({ code: 'configuration-invalid' });
		const { destination } = sink();
		await expect(
			new ManagedSftpRepositorySession().withSession({ ...access, ...invalid }, session =>
				session.archive(id, destination)
			)
		).rejects.toMatchObject({ code: 'configuration-invalid' });
		destination.destroy();
		expect(spawn).not.toHaveBeenCalled();
	});
	it('refuses fallback binaries rather than running unpinned PATH tools', async () => {
		(getBinaryPath as jest.Mock).mockReturnValue('restic');
		await expect(
			new ManagedSftpRepositorySession().withSession(access, session => session.snapshot(id))
		).rejects.toMatchObject({ code: 'execution-failed' });
		expect(spawn).not.toHaveBeenCalled();
	});
	it('does not inherit malicious repository/provider/password command environment', async () => {
		const previous = process.env.RESTIC_PASSWORD_COMMAND;
		process.env.RESTIC_PASSWORD_COMMAND = 'arbitrary-command';
		responses.push({ stdout: JSON.stringify([snapshot]) });
		try {
			await new ManagedSftpRepositorySession().withSession(access, session => session.snapshot(id));
			expect((spawn as jest.Mock).mock.calls[1][2].env).not.toHaveProperty(
				'RESTIC_PASSWORD_COMMAND'
			);
		} finally {
			if (previous === undefined) delete process.env.RESTIC_PASSWORD_COMMAND;
			else process.env.RESTIC_PASSWORD_COMMAND = previous;
		}
	});
	it('honors pre-spawn cancellation without starting a process', async () => {
		const controller = new AbortController();
		controller.abort();
		await expect(
			new ManagedSftpRepositorySession().withSession(
				access,
				session => session.snapshot(id),
				controller.signal
			)
		).rejects.toMatchObject({ code: 'cancelled' });
		expect(spawn).not.toHaveBeenCalled();
	});
	it('Phase 6 keeps its private session credentials inside the caller-owned workspace', async () => {
		const root = await fs.mkdtemp(path.join(os.tmpdir(), 'phase6-session-'));
		let configPath = '';
		responses.push({ stdout: JSON.stringify([snapshot]) });
		try {
			await new ManagedSftpRepositorySession().withSession(
				access,
				async session => {
					await session.snapshot(id);
					configPath = (spawn as jest.Mock).mock.calls[1][2].env.RCLONE_CONFIG;
					expect(path.dirname(path.dirname(configPath))).toBe(root);
					if (process.platform !== 'win32') {
						expect((await fs.stat(configPath)).mode & 0o777).toBe(0o600);
						expect((await fs.stat(path.dirname(configPath))).mode & 0o777).toBe(0o700);
					}
				},
				undefined,
				{ restoreTimeoutMs: 24 * 60 * 60_000, temporaryRoot: root }
			);
			expect(await fs.readdir(root)).toEqual([]);
		} finally {
			await fs.rm(root, { recursive: true, force: true });
		}
	});
	it('Phase 6 cleanup failure preserves successful validation and reports only a safe warning', async () => {
		const root = await fs.mkdtemp(path.join(os.tmpdir(), 'phase6-session-'));
		const warning = jest.fn();
		const remove = jest
			.spyOn(fs, 'rm')
			.mockRejectedValue(new Error('synthetic-private-provider-error'));
		try {
			await expect(
				new ManagedSftpRepositorySession().withSession(
					access,
					async () => ({ files: 1 }),
					undefined,
					{ restoreTimeoutMs: 24 * 60 * 60_000, temporaryRoot: root, cleanupWarning: warning }
				)
			).resolves.toEqual({ files: 1 });
			expect(warning).toHaveBeenCalledWith();
		} finally {
			remove.mockRestore();
			await fs.rm(root, { recursive: true, force: true });
		}
	});
	it('Phase 6 cleanup warning does not mask the original sanitized failure', async () => {
		const root = await fs.mkdtemp(path.join(os.tmpdir(), 'phase6-session-'));
		const warning = jest.fn();
		const remove = jest
			.spyOn(fs, 'rm')
			.mockRejectedValue(new Error('synthetic-private-cleanup-error'));
		responses.push({ stdout: 'invalid JSON' });
		try {
			await expect(
				new ManagedSftpRepositorySession().withSession(
					access,
					session => session.snapshot(id),
					undefined,
					{ restoreTimeoutMs: 24 * 60 * 60_000, temporaryRoot: root, cleanupWarning: warning }
				)
			).rejects.toMatchObject({ code: 'invalid-output' });
			expect(warning).toHaveBeenCalledWith();
		} finally {
			remove.mockRestore();
			await fs.rm(root, { recursive: true, force: true });
		}
	});
	it('ordinary Phase 4 callers retain their closed fatal cleanup error', async () => {
		const root = await fs.mkdtemp(path.join(os.tmpdir(), 'phase6-session-'));
		const remove = jest
			.spyOn(fs, 'rm')
			.mockRejectedValue(new Error('synthetic-private-cleanup-error'));
		try {
			await expect(
				new ManagedSftpRepositorySession().withSession(
					access,
					async () => ({ files: 1 }),
					undefined,
					{ restoreTimeoutMs: 30 * 60_000, temporaryRoot: root }
				)
			).rejects.toMatchObject({ code: 'cleanup-failed' });
		} finally {
			remove.mockRestore();
			await fs.rm(root, { recursive: true, force: true });
		}
	});
});
