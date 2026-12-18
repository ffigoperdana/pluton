import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useExportActivity } from '../../../hooks/useExportActivity';
import Modal from '../../common/Modal/Modal';
import Icon from '../../common/Icon/Icon';
import Button from '../../common/Button/Button';
import ReliableDownload from '../../Plan/Backups/ReliableDownload';
import { reliableActive } from '../../../utils/reliableDownload';
import { downloadBytes } from '../../../utils/downloadProgress';
import { API_URL } from '../../../utils/constants';
import {
   actOnServerActivity,
   activityElapsed,
   fetchActivityOverview,
   setReplicationPaused,
   type ActivityOverview,
   type ReplicationQueueItem,
   type RunningBackup,
   type ServerActivity,
} from '../../../utils/serverActivity';
import {
   ACTIVITY_ICONS,
   activityPage,
   exportStatus,
   runningBackupText,
   splitExports,
   type ActivityPage,
   type ActivityTone,
} from '../../../utils/activityView';
import styles from './ExportActivity.module.scss';

const Pill = ({ tone, icon, children }: { tone: ActivityTone; icon?: string; children: string }) => (
   <span className={`${styles.pill} ${styles[tone] || ''}`}>
      {icon && <Icon type={icon} size={12} />}
      {children}
   </span>
);

/** Shown only when a list has more than one page. */
const Pager = ({ label, view, onPage }: { label: string; view: ActivityPage; onPage: (page: number) => void }) =>
   view.totalPages > 1 ? (
      <nav className={styles.pager} aria-label={label}>
         <span aria-live="polite">
            {view.from}–{view.to} of {view.total}
         </span>
         <span className={styles.pagerControls}>
            <button type="button" disabled={view.page <= 1} onClick={() => onPage(view.page - 1)}>
               Previous
            </button>
            <span>
               Page {view.page} of {view.totalPages}
            </span>
            <button type="button" disabled={view.page >= view.totalPages} onClick={() => onPage(view.page + 1)}>
               Next
            </button>
         </span>
      </nav>
   ) : null;

const copies = (value: number) => `${value} ${value === 1 ? 'copy' : 'copies'}`;
const QUEUE_PILL: Record<ReplicationQueueItem['state'], { tone: ActivityTone; icon: string }> = {
   copying: { tone: 'running', icon: 'loading' },
   waiting: { tone: 'muted', icon: 'clock' },
   uncertain: { tone: 'attention', icon: 'error' },
   paused: { tone: 'waiting', icon: 'pause' },
};

/** What one plan in the replication queue is doing, in words (docs/ACTIVITY_REPLICATION_QUEUE.md). */
function queueText(entry: ReplicationQueueItem) {
   const to = entry.destinations.length ? ` · to ${entry.destinations.join(', ')}` : '';
   const waiting = entry.waitingMs !== null ? ` for ${activityElapsed(entry.waitingMs)}` : '';
   if (entry.state === 'copying')
      return {
         pill: 'Copying',
         meta: `Copying now${entry.pending ? ` · ${entry.pending} more ${entry.pending === 1 ? 'copy' : 'copies'} waiting` : ''}${to}`,
         progress: 'Runs in turns of up to 24 h. When a turn ends, the next plan in line goes first.',
      };
   if (entry.state === 'paused')
      return {
         pill: 'Paused',
         meta: `Paused ${activityElapsed(entry.pausedMs ?? 0)} ago${entry.pending ? ` · ${copies(entry.pending)} waiting` : ''}${to}`,
         progress: 'Its copies wait and other plans go first. Resume continues from the data already in the replica.',
      };
   if (entry.state === 'uncertain')
      return {
         pill: 'Uncertain',
         meta: `${copies(entry.uncertain)} uncertain${entry.pending ? ` · ${copies(entry.pending)} waiting` : ''}${to}`,
         progress: 'No replica copy runs until an administrator reviews the uncertain copy.',
      };
   return {
      pill: entry.position === 1 ? 'Next in line' : entry.position ? `#${entry.position} in line` : 'Waiting',
      meta: `${copies(entry.pending)} waiting${waiting}${to}`,
      progress:
         entry.position === 1
            ? 'Runs next, when the current copy finishes or its turn ends.'
            : entry.position
              ? `Waits for ${entry.position - 1} ${entry.position === 2 ? 'plan' : 'plans'} ahead of it.`
              : 'Waits for its turn.',
   };
}

/** One backup in progress (docs/ACTIVITY_RUNNING_BACKUPS.md): read only, with a link to its plan. */
const BackupRow = ({ backup }: { backup: RunningBackup }) => {
   const words = runningBackupText(backup);
   return (
      <li className={styles.card}>
         <span className={`${styles.kind} ${styles[words.tone] || ''}`} aria-hidden="true">
            <Icon type="backup" size={16} />
         </span>
         <div className={styles.body}>
            <div className={styles.titleRow}>
               <strong>{backup.plan ? backup.plan.name : 'Unknown plan'}</strong>
               <Pill tone={words.tone} icon={backup.state === 'queued' ? 'clock' : 'loading'}>
                  {words.pill}
               </Pill>
            </div>
            <span className={styles.meta}>{words.meta}</span>
            <span className={styles.progress}>{words.progress}</span>
            {backup.plan && (
               <div className={styles.actions}>
                  <a className={styles.link} href={`/plan/${encodeURIComponent(backup.plan.id)}`}>
                     Open plan
                  </a>
               </div>
            )}
         </div>
      </li>
   );
};

/**
 * The Activity button: the backups in progress (docs/ACTIVITY_RUNNING_BACKUPS.md), what the
 * server is reading from repositories apart from backups (docs/BACKUP_PRIORITY.md), the
 * replication queue per plan with Pause and Resume (docs/ACTIVITY_REPLICATION_QUEUE.md), and
 * the background exports of this session owner.
 */
export default function ExportActivity() {
   const { jobs, error, checking, manager } = useExportActivity();
   const [open, setOpen] = useState(false);
   const [selected, setSelected] = useState<string>();
   const [confirmStop, setConfirmStop] = useState<string>();
   const [busy, setBusy] = useState<string>();
   const [actionError, setActionError] = useState('');
   const [showEarlier, setShowEarlier] = useState(false);
   const [confirmPause, setConfirmPause] = useState<string>();
   const [queueNotice, setQueueNotice] = useState<{ text: string; failed: boolean }>();
   const [pages, setPages] = useState({ backups: 1, server: 1, queue: 1, current: 1, earlier: 1 });
   const turn = (list: keyof typeof pages) => (page: number) => setPages((value) => ({ ...value, [list]: page }));
   const client = useQueryClient();
   const server = useQuery<ActivityOverview, Error>({
      queryKey: ['server-activity'],
      queryFn: ({ signal }) => fetchActivityOverview(API_URL, signal),
      retry: false,
      refetchInterval: open ? 3000 : 15_000,
      refetchIntervalInBackground: false,
      refetchOnWindowFocus: true,
   });
   const activities = server.data?.items || [];
   // null: the server could not read the queue; undefined: not loaded yet.
   const queue = server.data ? server.data.replication : undefined;
   // null: the server could not read the backups in progress; undefined: not loaded yet.
   const backups = server.data ? server.data.backups : undefined;
   const backupsRunning = (backups || []).filter((backup) => backup.state === 'running').length;
   const backupsQueued = (backups || []).length - backupsRunning;
   const replicationQueued = (queue || []).filter((entry) => entry.state === 'waiting').length;
   // The button counts a queued backup (waiting for its Agent) with the plans queued for replication.
   const queued = replicationQueued + backupsQueued;
   const held = (queue || []).find((entry) => entry.uncertain > 0);
   const item = jobs.find((value) => value.job.id === selected);
   const exports = splitExports(jobs);
   const backupView = activityPage(backups || [], pages.backups);
   const serverView = activityPage(activities, pages.server);
   const queueView = activityPage(queue || [], pages.queue);
   const currentView = activityPage(exports.current, pages.current);
   const earlierView = activityPage(exports.earlier, pages.earlier);
   // Finished exports are history, not work: they never count as running.
   const exportCount = jobs.filter(({ job }) => reliableActive(job) || job.cleanupPending).length;
   const count = backupsRunning + activities.length + exportCount;
   const waiting = activities.filter((activity) => activity.state === 'paused').length;
   const tone = error ? styles.alert : waiting ? styles.waiting : count || queued ? styles.running : '';
   const pauseReplication = async (planId: string, paused: boolean) => {
      setBusy(`plan:${planId}`);
      setQueueNotice(undefined);
      try {
         setQueueNotice({ text: await setReplicationPaused(API_URL, planId, paused), failed: false });
         setConfirmPause(undefined);
      } catch (failure) {
         setQueueNotice({
            text: failure instanceof Error && failure.message ? failure.message : `Replication could not be ${paused ? 'paused' : 'resumed'}.`,
            failed: true,
         });
      } finally {
         setBusy(undefined);
         void client.invalidateQueries({ queryKey: ['server-activity'] });
         void client.invalidateQueries({ queryKey: ['plan', planId] });
      }
   };
   /** Pause asks first while a copy runs, since that copy stops; Resume and a waiting plan do not. */
   const pauseControls = (key: string, planId: string, copying: boolean) =>
      confirmPause === key ? (
         <div className={`${styles.actions} ${styles.confirm} ${styles.confirmPause}`}>
            <span>Pause? The running copy stops and continues from its recorded data on Resume.</span>
            <Button
               text={busy === `plan:${planId}` ? 'Pausing…' : 'Pause'}
               size="sm"
               variant="secondary"
               disabled={busy === `plan:${planId}`}
               onClick={() => void pauseReplication(planId, true)}
            />
            <Button
               text="Keep copying"
               size="sm"
               variant="tertiary"
               disabled={busy === `plan:${planId}`}
               onClick={() => setConfirmPause(undefined)}
            />
         </div>
      ) : (
         <div className={styles.actions}>
            <Button
               text={copying ? 'Pause replication…' : 'Pause replication'}
               icon="pause"
               size="sm"
               variant="tertiary"
               disabled={busy === `plan:${planId}`}
               onClick={() => (copying ? setConfirmPause(key) : void pauseReplication(planId, true))}
            />
         </div>
      );
   const queueRow = (entry: ReplicationQueueItem) => {
      const words = queueText(entry);
      const pill = QUEUE_PILL[entry.state];
      return (
         <li key={entry.plan.id} className={`${styles.card} ${entry.state === 'paused' ? styles.waiting : ''}`}>
            <span className={`${styles.kind} ${styles[pill.tone] || ''}`} aria-hidden="true">
               <Icon type="mirrors" size={16} />
            </span>
            <div className={styles.body}>
               <div className={styles.titleRow}>
                  <strong>{entry.plan.name}</strong>
                  <Pill tone={pill.tone} icon={pill.icon}>
                     {words.pill}
                  </Pill>
               </div>
               <span className={styles.meta}>{words.meta}</span>
               <span className={styles.progress}>{words.progress}</span>
               {entry.state === 'paused' ? (
                  <div className={styles.actions}>
                     <Button
                        text={busy === `plan:${entry.plan.id}` ? 'Resuming…' : 'Resume replication'}
                        icon="play"
                        size="sm"
                        variant="secondary"
                        disabled={busy === `plan:${entry.plan.id}`}
                        onClick={() => void pauseReplication(entry.plan.id, false)}
                     />
                  </div>
               ) : (
                  (entry.pending > 0 || entry.running > 0) && pauseControls(`queue:${entry.plan.id}`, entry.plan.id, entry.running > 0)
               )}
            </div>
         </li>
      );
   };
   const act = async (activity: ServerActivity, action: 'stop' | 'run-now') => {
      setBusy(activity.id);
      setActionError('');
      try {
         await actOnServerActivity(API_URL, activity.id, action);
         setConfirmStop(undefined);
      } catch (failure) {
         setActionError(failure instanceof Error && failure.message ? failure.message : 'The activity could not be changed.');
      } finally {
         setBusy(undefined);
         void client.invalidateQueries({ queryKey: ['server-activity'] });
      }
   };
   const exportRow = ({ backupId, job }: (typeof jobs)[number]) => {
      const status = exportStatus(job);
      return (
         <li key={job.id}>
            <button type="button" className={styles.exportItem} onClick={() => setSelected(job.id)}>
               <span className={`${styles.kind} ${styles[status.tone] || ''}`} aria-hidden="true">
                  <Icon type="compressed" size={16} />
               </span>
               <span className={styles.body}>
                  <span className={styles.titleRow}>
                     <strong>{job.mode === 'full' ? 'Full archive' : 'Regular files only'}</strong>
                     <Pill tone={status.tone} icon={status.tone === 'running' ? 'loading' : undefined}>
                        {status.label}
                     </Pill>
                  </span>
                  <span className={styles.meta}>
                     Backup {backupId}
                     {job.totalBytes ? ' · ' + downloadBytes(job.totalBytes) : ''} · {new Date(job.createdAt).toLocaleString()}
                  </span>
               </span>
               <span className={styles.chevron} aria-hidden="true">
                  <Icon type="arrow-right" size={14} />
               </span>
            </button>
         </li>
      );
   };
   return (
      <>
         <aside className={styles.floating} aria-label="Server activity">
            <button
               type="button"
               className={tone}
               onClick={() => {
                  setOpen(true);
                  void manager.refresh();
                  void server.refetch();
               }}
               aria-haspopup="dialog"
            >
               {tone && <span className={styles.dot} aria-hidden="true" />}
               <Icon type="progress" size={15} />
               Activity{count ? ' · ' + count + ' running' : ''}
               {queued ? ' · ' + queued + ' queued' : ''}
               {waiting ? ' · waiting for backup' : ''}
               {error ? ' · attention' : ''}
            </button>
         </aside>
         {open && (
            <Modal
               title="Activity"
               closeModal={() => {
                  setOpen(false);
                  setSelected(undefined);
                  setConfirmStop(undefined);
                  setConfirmPause(undefined);
                  setActionError('');
                  setQueueNotice(undefined);
                  setShowEarlier(false);
                  setPages({ backups: 1, server: 1, queue: 1, current: 1, earlier: 1 });
               }}
               width="640px"
               stableLayout
            >
               {item ? (
                  <>
                     <Button text="Back to activities" icon="arrow-left" size="sm" variant="tertiary" onClick={() => setSelected(undefined)} />
                     {item.job.mode === 'regular-files' && (
                        <p role="note">
                           Partial archive: symbolic links, special entries and extended attributes it cannot carry exactly are excluded. This
                           may not restore the complete application.
                        </p>
                     )}
                     <ReliableDownload
                        key={item.job.id}
                        backupId={item.backupId}
                        mode={item.job.mode}
                        initialId={item.job.id}
                        close={() => {
                           setSelected(undefined);
                           setOpen(false);
                        }}
                     />
                  </>
               ) : (
                  <div className={styles.panel}>
                     <div className={styles.summary}>
                        <span className={`${styles.stat} ${backupsRunning ? styles.running : backupsQueued ? styles.waiting : ''}`}>
                           <strong>{backupsRunning}</strong> {backupsRunning === 1 ? 'backup' : 'backups'} running
                           {backupsQueued ? `, ${backupsQueued} queued` : ''}
                        </span>
                        <span className={`${styles.stat} ${activities.length - waiting ? styles.running : ''}`}>
                           <strong>{activities.length - waiting}</strong> running on the server
                        </span>
                        <span className={`${styles.stat} ${waiting ? styles.waiting : ''}`}>
                           <strong>{waiting}</strong> waiting for backup
                        </span>
                        <span className={`${styles.stat} ${replicationQueued ? styles.waiting : ''}`}>
                           <strong>{replicationQueued}</strong> {replicationQueued === 1 ? 'plan' : 'plans'} queued for replication
                        </span>
                        <span className={`${styles.stat} ${exportCount ? styles.running : ''}`}>
                           <strong>{exportCount}</strong> {exportCount === 1 ? 'export' : 'exports'} in progress
                        </span>
                     </div>

                     <section className={styles.section} aria-labelledby="activity-backups">
                        <h3 id="activity-backups" className={styles.heading}>
                           <Icon type="backup" size={15} /> Backups
                        </h3>
                        <p className={styles.hint}>
                           <Icon type="info" size={13} /> Backups running now, on this server or on an Agent host, and backups queued for their Agent.
                           The long reads below wait for a backup on the same storage server. To follow or cancel a backup, open its plan.
                        </p>
                        {backups === null && <p role="alert">The backups in progress could not be read. They are checked again shortly.</p>}
                        {backups && !backups.length && (
                           <div className={styles.empty}>
                              <Icon type="check-circle" size={22} />
                              <p>No backup is running.</p>
                           </div>
                        )}
                        <ul className={styles.list}>
                           {backupView.items.map((backup) => (
                              <BackupRow key={backup.backupId} backup={backup} />
                           ))}
                        </ul>
                        <Pager label="Backup pages" view={backupView} onPage={turn('backups')} />
                     </section>

                     <section className={styles.section} aria-labelledby="activity-server">
                        <h3 id="activity-server" className={styles.heading}>
                           <Icon type="storages" size={15} /> Server work
                        </h3>
                        <p className={styles.hint}>
                           <Icon type="info" size={13} /> Long reads the server runs on backup repositories, apart from backups. Backups come first: a
                           list, index or comparison waits while a backup or replication uses the same storage server, then continues by itself.
                        </p>
                        {server.error && <p role="alert">{server.error.message}</p>}
                        {actionError && <p role="alert">{actionError}</p>}
                        {!server.error && !activities.length && (
                           <div className={styles.empty}>
                              <Icon type={server.isLoading ? 'loading' : 'check-circle'} size={22} />
                              <p>{server.isLoading ? 'Checking server activity…' : 'Nothing is running on the server.'}</p>
                           </div>
                        )}
                        <ul className={styles.list}>
                           {serverView.items.map((activity) => (
                              <li key={activity.id} className={`${styles.card} ${activity.state === 'paused' ? styles.waiting : ''}`}>
                                 <span
                                    className={`${styles.kind} ${activity.state === 'paused' ? styles.waiting : styles.running}`}
                                    aria-hidden="true"
                                 >
                                    <Icon type={ACTIVITY_ICONS[activity.kind]} size={16} />
                                 </span>
                                 <div className={styles.body}>
                                    <div className={styles.titleRow}>
                                       <strong>{activity.label}</strong>
                                       {activity.state === 'paused' ? (
                                          <Pill tone="waiting" icon="pause">
                                             Waiting for backup
                                          </Pill>
                                       ) : (
                                          <Pill tone="running" icon="loading">
                                             Running
                                          </Pill>
                                       )}
                                    </div>
                                    <span className={styles.meta}>
                                       {activity.plan ? activity.plan.name : 'Unknown plan'}
                                       {activity.backupId ? ` · backup ${activity.backupId}` : ''} · {activityElapsed(activity.elapsedMs)}
                                    </span>
                                    <span className={styles.progress}>{activity.progress}</span>
                                    {activity.runNow && (
                                       <span className={styles.note}>
                                          <Icon type="bolt" size={12} />
                                          Run now: backups do not pause this.
                                       </span>
                                    )}
                                    {(activity.canStop || activity.canRunNow) &&
                                       (confirmStop === activity.id ? (
                                          <div className={`${styles.actions} ${styles.confirm}`}>
                                             <span>Stop this? Its progress so far is discarded.</span>
                                             <Button
                                                text={busy === activity.id ? 'Stopping…' : 'Stop'}
                                                size="sm"
                                                variant="danger"
                                                disabled={busy === activity.id}
                                                onClick={() => void act(activity, 'stop')}
                                             />
                                             <Button
                                                text="Keep running"
                                                size="sm"
                                                variant="tertiary"
                                                disabled={busy === activity.id}
                                                onClick={() => setConfirmStop(undefined)}
                                             />
                                          </div>
                                       ) : (
                                          <div className={styles.actions}>
                                             {activity.canRunNow && activity.state === 'paused' && (
                                                <Button
                                                   text="Run now"
                                                   icon="play"
                                                   size="sm"
                                                   variant="secondary"
                                                   disabled={busy === activity.id}
                                                   onClick={() => void act(activity, 'run-now')}
                                                />
                                             )}
                                             {activity.canStop && (
                                                <Button
                                                   text="Stop…"
                                                   size="sm"
                                                   variant="tertiary"
                                                   disabled={busy === activity.id}
                                                   onClick={() => setConfirmStop(activity.id)}
                                                />
                                             )}
                                          </div>
                                       ))}
                                    {activity.kind === 'replication' &&
                                       activity.plan &&
                                       queue?.find((entry) => entry.plan.id === activity.plan?.id)?.state !== 'paused' &&
                                       pauseControls(`card:${activity.id}`, activity.plan.id, true)}
                                 </div>
                              </li>
                           ))}
                        </ul>
                        <Pager label="Server work pages" view={serverView} onPage={turn('server')} />
                     </section>

                     <section className={styles.section} aria-labelledby="activity-replication">
                        <h3 id="activity-replication" className={styles.heading}>
                           <Icon type="mirrors" size={15} /> Replication queue
                        </h3>
                        <p className={styles.hint}>
                           <Icon type="info" size={13} /> The server copies one replica at a time, in turns of up to 24 h. Pause a plan to let the
                           others go first: its running copy stops without failing, and Resume continues from the data already in the replica. Backups
                           are not affected.
                        </p>
                        {queue === null && <p role="alert">The replication queue could not be read. It is checked again shortly.</p>}
                        {queueNotice && <p role={queueNotice.failed ? 'alert' : 'status'}>{queueNotice.text}</p>}
                        {held && (
                           <p role="alert">
                              No replica copy runs: a copy of {held.plan.name} is uncertain. Ask an administrator to review it; the other plans wait
                              until then.
                           </p>
                        )}
                        {queue && !queue.length && (
                           <div className={styles.empty}>
                              <Icon type="check-circle" size={22} />
                              <p>No replica copy is waiting.</p>
                           </div>
                        )}
                        <ul className={styles.list}>{queueView.items.map(queueRow)}</ul>
                        <Pager label="Replication queue pages" view={queueView} onPage={turn('queue')} />
                     </section>

                     <section className={styles.section} aria-labelledby="activity-exports">
                        <div className={styles.sectionHeader}>
                           <h3 id="activity-exports" className={styles.heading}>
                              <Icon type="download" size={15} /> Exports
                           </h3>
                           <Button
                              text="Check exports"
                              icon="reload"
                              size="sm"
                              variant="tertiary"
                              disabled={checking}
                              onClick={() => void manager.refresh()}
                           />
                        </div>
                        <p className={styles.hint}>
                           <Icon type="info" size={13} /> Server-side archive preparation continues when you close this window or navigate. Browser
                           file transfers are separate; resume uses the existing authorized Range download.
                        </p>
                        {error && <p role="status">{error.message}</p>}
                        {!jobs.length && (
                           <div className={styles.empty}>
                              <Icon type={checking ? 'loading' : 'compressed'} size={22} />
                              <p>{checking ? 'Checking admitted exports…' : 'No admitted exports found for this session owner.'}</p>
                           </div>
                        )}
                        {!!jobs.length && !exports.current.length && <p className={styles.hint}>No export is running or ready to download.</p>}
                        <ul className={styles.list}>{currentView.items.map(exportRow)}</ul>
                        <Pager label="Export pages" view={currentView} onPage={turn('current')} />
                        {!!exports.earlier.length && (
                           <>
                              <button
                                 type="button"
                                 className={styles.toggle}
                                 aria-expanded={showEarlier}
                                 onClick={() => setShowEarlier((value) => !value)}
                              >
                                 <Icon type={showEarlier ? 'caret-up' : 'caret-down'} size={12} />
                                 {showEarlier ? 'Hide earlier exports' : `Show earlier exports (${exports.earlier.length})`}
                              </button>
                              {showEarlier && (
                                 <>
                                    <p className={styles.hint}>
                                       Failed, cancelled and expired exports, kept for reference. The server keeps at most 64 and removes the oldest
                                       finished one when a new export starts.
                                    </p>
                                    <ul className={`${styles.list} ${styles.earlier}`}>{earlierView.items.map(exportRow)}</ul>
                                    <Pager label="Earlier export pages" view={earlierView} onPage={turn('earlier')} />
                                 </>
                              )}
                           </>
                        )}
                     </section>
                  </div>
               )}
            </Modal>
         )}
      </>
   );
}
