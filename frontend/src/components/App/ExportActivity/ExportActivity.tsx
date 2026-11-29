import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useExportActivity } from '../../../hooks/useExportActivity';
import Modal from '../../common/Modal/Modal';
import ReliableDownload from '../../Plan/Backups/ReliableDownload';
import { reliableActive } from '../../../utils/reliableDownload';
import { downloadBytes } from '../../../utils/downloadProgress';
import { API_URL } from '../../../utils/constants';
import { actOnServerActivity, activityElapsed, fetchServerActivity, type ServerActivity } from '../../../utils/serverActivity';
import styles from './ExportActivity.module.scss';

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
   const exportCount = jobs.filter(({ job }) => reliableActive(job) || job.cleanupPending).length;
   const count = activities.length + exportCount;
   const paused = activities.some((activity) => activity.state === 'paused');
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
   return (
      <>
         <aside className={styles.floating} aria-label="Server activity">
            <button
               type="button"
               onClick={() => {
                  setOpen(true);
                  void manager.refresh();
                  void server.refetch();
               }}
               aria-haspopup="dialog"
            >
               Activity{count ? ' · ' + count + ' running' : jobs.length ? ' · ' + jobs.length : ''}
               {paused ? ' · waiting for backup' : ''}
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
               }}
               width="600px"
               stableLayout
            >
               {item ? (
                  <>
                     <button type="button" onClick={() => setSelected(undefined)}>
                        Back to activities
                     </button>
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
                  <>
                     <h3 className={styles.heading}>Server work</h3>
                     <p>
                        Long reads the server runs on backup repositories, apart from backups. Backups come first: a list, index or comparison waits
                        while a backup or replication uses the same storage server, then continues by itself.
                     </p>
                     {server.error && <p role="alert">{server.error.message}</p>}
                     {actionError && <p role="alert">{actionError}</p>}
                     {!server.error && !activities.length && (
                        <p>{server.isLoading ? 'Checking server activity…' : 'Nothing is running on the server.'}</p>
                     )}
                     <ul className={styles.list}>
                        {activities.map((activity) => (
                           <li key={activity.id} className={styles.activity}>
                              <strong>
                                 {activity.label}
                                 {activity.state === 'paused' ? ' · waiting for backup' : ''}
                              </strong>
                              <span>
                                 {activity.plan ? activity.plan.name : 'Unknown plan'}
                                 {activity.backupId ? ` · backup ${activity.backupId}` : ''} · {activityElapsed(activity.elapsedMs)}
                              </span>
                              <span>{activity.progress}</span>
                              {activity.runNow && <span>Run now: backups do not pause this.</span>}
                              {(activity.canStop || activity.canRunNow) && (
                                 <div className={styles.actions}>
                                    {confirmStop === activity.id ? (
                                       <>
                                          <span>Stop this? Its progress so far is discarded.</span>
                                          <button type="button" disabled={busy === activity.id} onClick={() => void act(activity, 'stop')}>
                                             {busy === activity.id ? 'Stopping…' : 'Stop'}
                                          </button>
                                          <button type="button" disabled={busy === activity.id} onClick={() => setConfirmStop(undefined)}>
                                             Keep running
                                          </button>
                                       </>
                                    ) : (
                                       <>
                                          {activity.canRunNow && activity.state === 'paused' && (
                                             <button type="button" disabled={busy === activity.id} onClick={() => void act(activity, 'run-now')}>
                                                Run now
                                             </button>
                                          )}
                                          {activity.canStop && (
                                             <button type="button" disabled={busy === activity.id} onClick={() => setConfirmStop(activity.id)}>
                                                Stop…
                                             </button>
                                          )}
                                       </>
                                    )}
                                 </div>
                              )}
                           </li>
                        ))}
                     </ul>
                     <h3 className={styles.heading}>Exports</h3>
                     <p>
                        Server-side archive preparation continues when you close this window or navigate. Browser file transfers are separate; resume
                        uses the existing authorized Range download.
                     </p>
                     {error && <p role="status">{error.message}</p>}
                     <button type="button" disabled={checking} onClick={() => void manager.refresh()}>
                        Check exports
                     </button>
                     {!jobs.length && <p>{checking ? 'Checking admitted exports…' : 'No admitted exports found for this session owner.'}</p>}
                     <ul className={styles.list}>
                        {jobs.map(({ backupId, job }) => (
                           <li key={job.id}>
                              <button type="button" onClick={() => setSelected(job.id)}>
                                 <strong>{job.mode === 'full' ? 'Full archive' : 'Regular files only'}</strong>
                                 <span>
                                    Backup {backupId} ·{' '}
                                    {job.cleanupPending ? 'Cleanup pending' : job.state === 'ready' ? 'Ready — server archive verified' : job.state}
                                 </span>
                                 <span>
                                    {job.totalBytes ? downloadBytes(job.totalBytes) + ' · ' : ''}
                                    {new Date(job.createdAt).toLocaleString()}
                                 </span>
                              </button>
                           </li>
                        ))}
                     </ul>
                  </>
               )}
            </Modal>
         )}
      </>
   );
}
