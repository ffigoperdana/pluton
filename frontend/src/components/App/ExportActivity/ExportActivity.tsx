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
import { actOnServerActivity, activityElapsed, fetchServerActivity, type ServerActivity } from '../../../utils/serverActivity';
import { ACTIVITY_ICONS, activityPage, exportStatus, splitExports, type ActivityPage, type ActivityTone } from '../../../utils/activityView';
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

/**
 * The Activity button: what the server is reading from repositories apart from backups
 * (docs/BACKUP_PRIORITY.md), and the background exports of this session owner.
 */
export default function ExportActivity() {
   const { jobs, error, checking, manager } = useExportActivity();
   const [open, setOpen] = useState(false);
   const [selected, setSelected] = useState<string>();
   const [confirmStop, setConfirmStop] = useState<string>();
   const [busy, setBusy] = useState<string>();
   const [actionError, setActionError] = useState('');
   const [showEarlier, setShowEarlier] = useState(false);
   const [pages, setPages] = useState({ server: 1, current: 1, earlier: 1 });
   const turn = (list: keyof typeof pages) => (page: number) => setPages((value) => ({ ...value, [list]: page }));
   const client = useQueryClient();
   const server = useQuery<ServerActivity[], Error>({
      queryKey: ['server-activity'],
      queryFn: ({ signal }) => fetchServerActivity(API_URL, signal),
      retry: false,
      refetchInterval: open ? 3000 : 15_000,
      refetchIntervalInBackground: false,
      refetchOnWindowFocus: true,
   });
   const activities = server.data || [];
   const item = jobs.find((value) => value.job.id === selected);
   const exports = splitExports(jobs);
   const serverView = activityPage(activities, pages.server);
   const currentView = activityPage(exports.current, pages.current);
   const earlierView = activityPage(exports.earlier, pages.earlier);
   // Finished exports are history, not work: they never count as running.
   const exportCount = jobs.filter(({ job }) => reliableActive(job) || job.cleanupPending).length;
   const count = activities.length + exportCount;
   const waiting = activities.filter((activity) => activity.state === 'paused').length;
   const tone = error ? styles.alert : waiting ? styles.waiting : count ? styles.running : '';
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
                  setActionError('');
                  setShowEarlier(false);
                  setPages({ server: 1, current: 1, earlier: 1 });
               }}
               width="640px"
               stableLayout
            >
               {item ? (
                  <>
                     <Button text="Back to activities" icon="arrow-left" size="sm" variant="tertiary" onClick={() => setSelected(undefined)} />
                     {item.job.mode === 'regular-files' && (
                        <p role="note">
                           Partial archive: symbolic links and special entries are excluded. This may not restore the complete application.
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
                        <span className={`${styles.stat} ${activities.length - waiting ? styles.running : ''}`}>
                           <strong>{activities.length - waiting}</strong> running on the server
                        </span>
                        <span className={`${styles.stat} ${waiting ? styles.waiting : ''}`}>
                           <strong>{waiting}</strong> waiting for backup
                        </span>
                        <span className={`${styles.stat} ${exportCount ? styles.running : ''}`}>
                           <strong>{exportCount}</strong> {exportCount === 1 ? 'export' : 'exports'} in progress
                        </span>
                     </div>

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
                                 </div>
                              </li>
                           ))}
                        </ul>
                        <Pager label="Server work pages" view={serverView} onPage={turn('server')} />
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
