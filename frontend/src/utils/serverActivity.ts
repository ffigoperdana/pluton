/**
 * Long reads the server runs on repositories, apart from backups: MinIO object lists,
 * attachment catalogs, Browse indexes, snapshot comparisons and replication transfers
 * (docs/BACKUP_PRIORITY.md). Responses are untrusted; anything unexpected is refused.
 */
export type ServerActivityKind = 'minio-objects' | 'attachment-catalog' | 'snapshot-index' | 'snapshot-comparison' | 'replication';

export type ServerActivity = {
   id: string;
   kind: ServerActivityKind;
   /** `paused`: waiting while a backup or replication uses the same storage server. */
   state: 'running' | 'paused';
   label: string;
   progress: string;
   plan: { id: string; name: string } | null;
   backupId: string | null;
   elapsedMs: number;
   runNow: boolean;
   canStop: boolean;
   canRunNow: boolean;
};

/**
 * One plan in the replication queue (docs/ACTIVITY_REPLICATION_QUEUE.md): the server copies one
 * replica at a time; a plan copies, waits in line, waits behind an uncertain copy, or is paused.
 */
export type ReplicationQueueItem = {
   plan: { id: string; name: string };
   state: 'copying' | 'waiting' | 'uncertain' | 'paused';
   pending: number;
   running: number;
   uncertain: number;
   /** Place in line of a waiting plan; 1 runs next. */
   position: number | null;
   waitingMs: number | null;
   pausedMs: number | null;
   destinations: string[];
};

/** An Agent lifecycle stage, or `queued` while a backup waits for its Agent. */
export type RunningBackupStage =
   | 'queued'
   | 'preparing-backup'
   | 'validating-source'
   | 'preparing-storage'
   | 'checking-existing-snapshot'
   | 'preparing-database'
   | 'pre-backup'
   | 'dumping-database'
   | 'preparing-repository'
   | 'backing-up'
   | 'verifying-snapshot'
   | 'post-backup'
   | 'cleanup';

/**
 * One backup in progress, on this server or on an Agent (docs/ACTIVITY_RUNNING_BACKUPS.md).
 * Read only: a backup is cancelled from its plan page.
 */
export type RunningBackup = {
   backupId: string;
   plan: { id: string; name: string } | null;
   /** The device or Agent that runs it; null for this server or an unknown source. */
   source: string | null;
   local: boolean;
   state: 'queued' | 'running';
   stage: RunningBackupStage;
   attempt: number;
   files: number;
   bytes: number;
   totalFiles: number;
   totalBytes: number;
   elapsedMs: number;
};

/**
 * Server work, the replication queue and the backups in progress. `replication` and `backups`
 * are null when the server could not read them.
 */
export type ActivityOverview = {
   items: ServerActivity[];
   replication: ReplicationQueueItem[] | null;
   backups: RunningBackup[] | null;
};

export class ServerActivityError extends Error {
   readonly status: number;
   constructor(message: string, status: number) {
      super(message);
      this.status = status;
   }
}

const KINDS: ServerActivityKind[] = ['minio-objects', 'attachment-catalog', 'snapshot-index', 'snapshot-comparison', 'replication'];
const ID = /^(minio|attachment|recovery|replication):[A-Za-z0-9_-]{1,128}$/;
const count = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0;
const text = (value: unknown, max: number) =>
   typeof value === 'string' && value.length <= max && ![...value].some((character) => character.charCodeAt(0) <= 0x1f);
type Untrusted = { [key: string]: unknown };
const record = (value: unknown): Untrusted | undefined =>
   value && typeof value === 'object' && !Array.isArray(value) ? (value as Untrusted) : undefined;

function validItem(entry: unknown): entry is ServerActivity {
   const value = record(entry);
   const plan = value?.plan === null ? null : record(value?.plan);
   return (
      !!value &&
      text(value.id, 160) &&
      ID.test(value.id as string) &&
      KINDS.includes(value.kind as ServerActivityKind) &&
      (value.state === 'running' || value.state === 'paused') &&
      text(value.label, 200) &&
      text(value.progress, 300) &&
      (plan === null || (!!plan && text(plan.id, 128) && text(plan.name, 200))) &&
      (value.backupId === null || text(value.backupId, 128)) &&
      count(value.elapsedMs) &&
      ['runNow', 'canStop', 'canRunNow'].every((key) => typeof value[key] === 'boolean')
   );
}

export function parseServerActivity(data: unknown): ServerActivity[] {
   const items = record(record(data)?.result)?.items;
   if (Array.isArray(items) && items.length <= 200 && items.every(validItem)) return items;
   throw new ServerActivityError('Server activity could not be verified. Retry shortly.', 0);
}

const QUEUE_STATES: ReplicationQueueItem['state'][] = ['copying', 'waiting', 'uncertain', 'paused'];
const optionalCount = (value: unknown) => value === null || count(value);

function validQueueItem(entry: unknown): entry is ReplicationQueueItem {
   const value = record(entry);
   const plan = record(value?.plan);
   const destinations = value?.destinations;
   return (
      !!value &&
      !!plan &&
      text(plan.id, 128) &&
      (plan.id as string).length > 0 &&
      text(plan.name, 200) &&
      QUEUE_STATES.includes(value.state as ReplicationQueueItem['state']) &&
      ['pending', 'running', 'uncertain'].every((key) => count(value[key])) &&
      (value.position === null || (count(value.position) && (value.position as number) >= 1)) &&
      optionalCount(value.waitingMs) &&
      optionalCount(value.pausedMs) &&
      Array.isArray(destinations) &&
      destinations.length <= 4 &&
      destinations.every((name) => text(name, 200))
   );
}

/** The replication queue: missing (an older server) is empty, null is unreadable, anything else is refused. */
export function parseReplicationQueue(data: unknown): ReplicationQueueItem[] | null {
   const replication = record(record(data)?.result)?.replication;
   if (replication === undefined) return [];
   if (replication === null) return null;
   if (Array.isArray(replication) && replication.length <= 100 && replication.every(validQueueItem)) return replication;
   throw new ServerActivityError('Server activity could not be verified. Retry shortly.', 0);
}

const BACKUP_STAGES: RunningBackupStage[] = [
   'queued',
   'preparing-backup',
   'validating-source',
   'preparing-storage',
   'checking-existing-snapshot',
   'preparing-database',
   'pre-backup',
   'dumping-database',
   'preparing-repository',
   'backing-up',
   'verifying-snapshot',
   'post-backup',
   'cleanup',
];

function validRunningBackup(entry: unknown): entry is RunningBackup {
   const value = record(entry);
   const plan = value?.plan === null ? null : record(value?.plan);
   return (
      !!value &&
      text(value.backupId, 128) &&
      (value.backupId as string).length > 0 &&
      (plan === null || (!!plan && text(plan.id, 128) && (plan.id as string).length > 0 && text(plan.name, 200))) &&
      (value.source === null || text(value.source, 200)) &&
      typeof value.local === 'boolean' &&
      (value.state === 'queued' || value.state === 'running') &&
      BACKUP_STAGES.includes(value.stage as RunningBackupStage) &&
      count(value.attempt) &&
      (value.attempt as number) >= 1 &&
      ['files', 'bytes', 'totalFiles', 'totalBytes', 'elapsedMs'].every((key) => count(value[key]))
   );
}

/** The backups in progress: missing (an older server) is empty, null is unreadable, anything else is refused. */
export function parseRunningBackups(data: unknown): RunningBackup[] | null {
   const backups = record(record(data)?.result)?.backups;
   if (backups === undefined) return [];
   if (backups === null) return null;
   if (Array.isArray(backups) && backups.length <= 100 && backups.every(validRunningBackup)) return backups;
   throw new ServerActivityError('Server activity could not be verified. Retry shortly.', 0);
}

async function request(url: string, method: 'GET' | 'POST', signal?: AbortSignal) {
   const response = await fetch(url, { method, credentials: 'include', cache: 'no-store', redirect: 'error', signal });
   const data: unknown = await response.json().catch(() => undefined);
   if (!response.ok) {
      const error = record(data)?.error;
      throw new ServerActivityError(text(error, 500) ? (error as string) : 'Server activity is unavailable.', response.status);
   }
   return data;
}

export async function fetchServerActivity(api: string, signal?: AbortSignal) {
   return parseServerActivity(await request(`${api}/activity`, 'GET', signal));
}

/** Server work, the replication queue and the backups in progress, from one request. */
export async function fetchActivityOverview(api: string, signal?: AbortSignal): Promise<ActivityOverview> {
   const data = await request(`${api}/activity`, 'GET', signal);
   return { items: parseServerActivity(data), replication: parseReplicationQueue(data), backups: parseRunningBackups(data) };
}

/**
 * Pauses or resumes the replication of one plan (docs/REPLICATION_PAUSE.md) and returns the
 * server's confirmation. Backups of the plan are not affected.
 */
export async function setReplicationPaused(api: string, planId: string, paused: boolean) {
   if (!text(planId, 128) || !planId) throw new ServerActivityError('Select one plan.', 400);
   const data = record(
      await request(`${api}/plans/${encodeURIComponent(planId)}/action/${paused ? 'replication-pause' : 'replication-resume'}`, 'POST'),
   );
   if (data?.success !== true) throw new ServerActivityError('The server did not confirm the change.', 0);
   return text(data.message, 300) && data.message ? (data.message as string) : paused ? 'Replication paused.' : 'Replication resumed.';
}

/** Stops a read, or lets it run while a backup uses its storage server. */
export async function actOnServerActivity(api: string, id: string, action: 'stop' | 'run-now') {
   if (!ID.test(id)) throw new ServerActivityError('Select one activity.', 400);
   const data = record(record(await request(`${api}/activity/${encodeURIComponent(id)}/${action}`, 'POST'))?.result);
   if (data?.done !== true) throw new ServerActivityError('The server did not confirm the change.', 0);
}

export function activityElapsed(ms: number) {
   const minutes = Math.floor(ms / 60_000);
   if (minutes < 1) return 'less than a minute';
   if (minutes < 60) return `${minutes} min`;
   return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}
