import { AppError } from '../utils/AppError';
import { planLogger } from '../utils/logger';

/**
 * Backups come first (docs/BACKUP_PRIORITY.md). Long reads that this server runs on
 * a repository for a person (a MinIO object list, an attachment catalog, a Browse
 * index, a snapshot comparison) wait while a backup or a replication transfer uses
 * the same storage server, and stop when one starts there: a scheduled backup must
 * not fail its repository check because a list loads the storage server.
 *
 * Each long read registers as a participant. Every tick, a participant pauses what a
 * backup now holds and resumes what nothing holds any more. "Run now" lets a person
 * start or keep one read regardless. Restores, downloads and exports never wait.
 */
export const BACKUP_PRIORITY_LIMITS = Object.freeze({
	/** How often running reads are checked. A backup is queued before its Agent starts. */
	tickMs: 5_000,
	/** Storage servers in use are read again after this long. */
	cacheMs: 2_000,
	/** Server identity of a storage, kept this long. */
	serverMs: 60_000,
	/** A backup in progress for longer than this is stale (as for prepared indexes). */
	activeWindowMs: 24 * 3_600_000,
	/** Remembered backup storages and server identities. */
	remembered: 512,
});

export type BackupPrioritySource = {
	/** Storages used by a managed backup in progress or a running replication transfer. */
	busyStorages(since: Date): Promise<string[]>;
	/** The storage of a backup's repository, or undefined when the backup is unknown. */
	storageOf(backupId: string): Promise<string | undefined>;
	/** The storage record, for its server identity. */
	storage(
		storageId: string
	): Promise<{ type?: string | null; settings?: unknown } | null | undefined>;
};

export type BackupPriority = {
	/** True while a backup or a replication transfer uses the storage server of one of these backups. */
	held(...backupIds: string[]): Promise<boolean>;
};

export type BackupPriorityParticipant = {
	/** Pauses the reads a backup now holds and resumes the ones nothing holds. */
	enforce(priority: BackupPriority): Promise<void>;
};

/** A read that waits for a backup: the client may ask again later or with "Run now". */
export class BackupPriorityError extends AppError {
	readonly code = 'backup-priority';
	constructor(
		message = 'A backup or a replication is using the storage server of this snapshot. Start again when it finishes, or choose Run now.'
	) {
		super(409, message);
		Object.setPrototypeOf(this, BackupPriorityError.prototype);
	}
}

/** Two SFTP storages on one host and port are one server; any other storage is its own. */
export function storageServer(
	storageId: string,
	storage: { type?: string | null; settings?: unknown } | null | undefined
): string {
	const settings = (storage?.settings || {}) as { host?: unknown; port?: unknown };
	if (storage?.type === 'sftp' && typeof settings.host === 'string' && settings.host.trim()) {
		const port = Number(settings.port);
		return `sftp://${settings.host.trim().toLowerCase()}:${Number.isInteger(port) && port > 0 ? port : 22}`;
	}
	return `storage:${storageId}`;
}

export class BackupPriorityGuard implements BackupPriority {
	private readonly participants: BackupPriorityParticipant[] = [];
	private busy?: { at: number; servers: Promise<Set<string>> };
	private readonly storages = new Map<string, string>();
	private readonly servers = new Map<string, { at: number; server: string }>();
	private timer?: ReturnType<typeof setInterval>;
	private ticking = false;

	constructor(
		private readonly source: BackupPrioritySource,
		private readonly limits = BACKUP_PRIORITY_LIMITS,
		private readonly now = Date.now
	) {}

	add(participant: BackupPriorityParticipant) {
		this.participants.push(participant);
	}

	start() {
		if (this.timer) return;
		this.timer = setInterval(() => void this.tick(), this.limits.tickMs);
		this.timer.unref();
	}

	close() {
		if (this.timer) clearInterval(this.timer);
		this.timer = undefined;
	}

	async held(...backupIds: string[]): Promise<boolean> {
		try {
			const servers = await this.busyServers();
			if (!servers.size) return false;
			for (const backupId of backupIds) {
				const storage = await this.storageOf(backupId);
				if (storage && servers.has(await this.serverOf(storage))) return true;
			}
			return false;
		} catch {
			// An unknown state counts as held: backups come first. "Run now" still starts a read.
			return true;
		}
	}

	/** One pass over every participant; never overlaps itself. */
	async tick() {
		if (this.ticking) return;
		this.ticking = true;
		try {
			// A participant that throws, even synchronously, never stops the others.
			for (const participant of this.participants)
				await Promise.resolve()
					.then(() => participant.enforce(this))
					.catch(error =>
						planLogger('backup-priority').warn(
							{ reason: error instanceof Error ? error.name : 'unknown' },
							'Backup priority check failed.'
						)
					);
		} finally {
			this.ticking = false;
		}
	}

	private busyServers() {
		const now = this.now();
		if (this.busy && now - this.busy.at < this.limits.cacheMs) return this.busy.servers;
		const servers = (async () => {
			const storages = await this.source.busyStorages(new Date(now - this.limits.activeWindowMs));
			return new Set(await Promise.all([...new Set(storages)].map(id => this.serverOf(id))));
		})();
		this.busy = { at: now, servers };
		servers.catch(() => {
			if (this.busy?.servers === servers) this.busy = undefined;
		});
		return servers;
	}

	private async storageOf(backupId: string) {
		const known = this.storages.get(backupId);
		if (known) return known;
		const storage = await this.source.storageOf(backupId);
		if (!storage) return undefined;
		if (this.storages.size >= this.limits.remembered) this.storages.clear();
		this.storages.set(backupId, storage);
		return storage;
	}

	private async serverOf(storageId: string) {
		const now = this.now();
		const known = this.servers.get(storageId);
		if (known && now - known.at < this.limits.serverMs) return known.server;
		const server = storageServer(storageId, await this.source.storage(storageId));
		if (this.servers.size >= this.limits.remembered) this.servers.clear();
		this.servers.set(storageId, { at: now, server });
		return server;
	}
}
