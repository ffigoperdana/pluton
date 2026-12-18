import { reliableActive, type ReliableJob } from './reliableDownload';
import { remoteStageLabel } from './remoteProgress';
import { activityElapsed, type RunningBackup, type ServerActivityKind } from './serverActivity';

/** How the Activity panel presents work: icons, status pills and which exports are current. */
export type ActivityTone = 'running' | 'waiting' | 'ready' | 'attention' | 'failed' | 'muted';

export const ACTIVITY_ICONS: Record<ServerActivityKind, string> = {
   'minio-objects': 'box',
   'attachment-catalog': 'files',
   'snapshot-index': 'search',
   'snapshot-comparison': 'compare',
   replication: 'mirrors',
};

const PREPARING: Record<string, string> = {
   queued: 'Queued',
   validating: 'Checking',
   exporting: 'Preparing archive',
   uploading: 'Uploading',
   verifying: 'Verifying',
};

export function exportStatus(job: ReliableJob, now = Date.now()): { label: string; tone: ActivityTone } {
   if (job.cleanupPending) return { label: 'Cleanup pending', tone: 'attention' };
   if (reliableActive(job)) return { label: PREPARING[job.state] || 'Preparing archive', tone: 'running' };
   if (job.state === 'ready' && (job.expiresAt || 0) > now) return { label: 'Ready — server archive verified', tone: 'ready' };
   if (job.state === 'failed') return { label: 'Failed', tone: 'failed' };
   if (job.state === 'cancelled') return { label: 'Cancelled', tone: 'muted' };
   return { label: 'Expired', tone: 'muted' };
}

/** Running, waiting for cleanup, or ready to download. Everything else is history. */
export const currentExport = (job: ReliableJob, now = Date.now()) =>
   !!job.cleanupPending || reliableActive(job) || (job.state === 'ready' && (job.expiresAt || 0) > now);

/** Cards per page in each Activity list, so a busy server does not make one long scroll. */
export const ACTIVITY_PAGE_SIZE = 5;

/** One page of a list; a page beyond the end (the list shrank) shows the last page. */
export function activityPage<T>(items: T[], page: number, size = ACTIVITY_PAGE_SIZE) {
   const totalPages = Math.max(1, Math.ceil(items.length / size));
   const current = Math.min(Math.max(1, Math.floor(page) || 1), totalPages);
   const start = (current - 1) * size;
   return {
      items: items.slice(start, start + size),
      page: current,
      totalPages,
      from: items.length ? start + 1 : 0,
      to: Math.min(start + size, items.length),
      total: items.length,
   };
}
export type ActivityPage = Omit<ReturnType<typeof activityPage>, 'items'>;

/** Binary units, as the server's activity texts use them. */
export function activityBytes(value: number) {
   const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
   let amount = Number.isFinite(value) && value > 0 ? value : 0;
   let unit = 0;
   while (amount >= 1024 && unit < units.length - 1) {
      amount /= 1024;
      unit++;
   }
   return `${unit ? amount.toFixed(1) : amount} ${units[unit]}`;
}

/** What one backup in progress is doing, in words (docs/ACTIVITY_RUNNING_BACKUPS.md). */
export function runningBackupText(backup: RunningBackup) {
   const counters = backup.files || backup.bytes ? ` · ${backup.files.toLocaleString('en-US')} files · ${activityBytes(backup.bytes)} processed` : '';
   return {
      pill: backup.state === 'queued' ? 'Queued' : 'Running',
      tone: (backup.state === 'queued' ? 'muted' : 'running') as ActivityTone,
      meta: `${backup.local ? 'This server' : backup.source || 'Unknown source'} · backup ${backup.backupId} · ${activityElapsed(backup.elapsedMs)}`,
      // A backup this server runs waits for its turn on the server, not for an Agent.
      progress: `${backup.local && backup.stage === 'queued' ? 'Queued' : remoteStageLabel(backup.stage)}${counters}${
         backup.attempt > 1 ? ` · attempt ${backup.attempt}` : ''
      }`,
   };
}

/** Newest first; current exports above the history the server keeps (at most 64, oldest removed first). */
export function splitExports<T extends { job: ReliableJob }>(items: T[], now = Date.now()) {
   const newest = [...items].sort((a, b) => b.job.createdAt - a.job.createdAt);
   return {
      current: newest.filter(({ job }) => currentExport(job, now)),
      earlier: newest.filter(({ job }) => !currentExport(job, now)),
   };
}
