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
