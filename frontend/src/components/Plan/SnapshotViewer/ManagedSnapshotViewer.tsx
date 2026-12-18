import AssistedRecovery from '../../Restore/AssistedRecovery/AssistedRecovery';
import Modal from '../../common/Modal/Modal';
import { downloadSnapshotItem } from '../../../utils/snapshotItemDownload';
import { downloadFailure } from '../../../utils/downloadFailure';
import { Fragment, useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { toast } from 'react-toastify';
import type { FileItem } from '../../../@types/system';
import { API_URL } from '../../../utils/constants';
import { APP_NAME } from '../../../utils/brand';
import { fetchManagedSnapshotPage, snapshotParent, type ManagedSnapshotQuery } from '../../../utils/managedSnapshotBrowse';
import { useRestoreBackup } from '../../../services/restores';
import { formatBytes, isMobile } from '../../../utils/helpers';
import Icon from '../../common/Icon/Icon';
import ActionModal from '../../common/ActionModal/ActionModal';
import SnapshotBrowserToolbar from '../../common/SnapshotBrowser/SnapshotBrowserToolbar';
import SnapshotBrowserFileList from '../../common/SnapshotBrowser/SnapshotBrowserFileList';
import SnapshotViewerFile from './SnapshotViewerFile';
import ManagedSnapshotDirectories from './ManagedSnapshotDirectories';
import RestoreSelectionBar from './RestoreSelectionBar';
import { includeState } from '../../../utils/restoreSelection';
import type { SnapshotViewerProps } from './SnapshotViewer';
import classes from '../../common/SnapshotBrowser/SnapshotBrowser.module.scss';
import reviewClasses from './SnapshotReview.module.scss';
import { useSnapshotComparison } from '../../../hooks/useSnapshotComparison';
import { BackupPriorityWait, comparisonFailureMessage, snapshotRequest, type ChangeFilter } from '../../../utils/snapshotReview';

const consumeRetry = (request: { current: boolean }) => {
   const retry = request.current;
   request.current = false;
   return retry;
};

type ManagedViewerProps = SnapshotViewerProps & {
   selection?: { includes: string[]; excludes: string[]; onChange: (includes: string[], excludes: string[]) => void };
};
const noReview = {
   query: { data: undefined, isError: false },
   action: { isPending: false, isError: false, mutate: () => {} },
} as unknown as ReturnType<typeof useSnapshotComparison>;
function ComparedViewer(props: ManagedViewerProps) {
   const review = useSnapshotComparison(props.backup.id, !!props.comparison?.enabled);
   return <ManagedViewer {...props} review={review} />;
}
export default function ManagedSnapshotViewer(props: ManagedViewerProps) {
   return props.comparison ? <ComparedViewer {...props} /> : <ManagedViewer {...props} />;
}
/** Only the current page is retained. Managed metadata never enters Dexie. */
function ManagedViewer({
   assisted = false,
   recoveryPolicy,
   backup,
   planId,
   onClose,
   comparison,
   selection,
   toolbarLeftContent,
   review = noReview,
}: ManagedViewerProps & { review?: ReturnType<typeof useSnapshotComparison> }) {
   const [directory, setDirectory] = useState('');
   const [search, setSearch] = useState('');
   const [debouncedSearch, setDebouncedSearch] = useState('');
   const [offset, setOffset] = useState(0);
   const [sort, setSort] = useState<ManagedSnapshotQuery['sort']>('name');
   const [order, setOrder] = useState<ManagedSnapshotQuery['order']>('asc');
   const [selected, setSelected] = useState<FileItem | null>(null);
   const [downloadSelection, setDownloadSelection] = useState<FileItem | null>(null);
   const [downloadBusy, setDownloadBusy] = useState(false);
   const [downloadError, setDownloadError] = useState('');
   const downloadStop = useRef<AbortController>();
   useEffect(
      () => () => {
         downloadStop.current?.abort();
         downloadStop.current = undefined;
      },
      [],
   );
   const closeDownload = () => {
      downloadStop.current?.abort();
      downloadStop.current = undefined;
      setDownloadBusy(false);
      setDownloadSelection(null);
      setDownloadError('');
   };
   const downloadItem = async () => {
      if (!downloadSelection || downloadStop.current) return;
      const stop = new AbortController();
      downloadStop.current = stop;
      setDownloadBusy(true);
      setDownloadError('');
      const timer = setTimeout(() => stop.abort(), 35000);
      try {
         await downloadSnapshotItem(
            API_URL,
            backup.id,
            downloadSelection.path,
            downloadSelection.isDirectory,
            downloadSelection.size || 0,
            stop.signal,
         );
         if (!stop.signal.aborted) {
            toast.info('Download requested. Check your browser Downloads for progress or errors.');
            closeDownload();
         }
      } catch (error) {
         if (downloadStop.current === stop) setDownloadError(downloadFailure(error).message);
      } finally {
         clearTimeout(timer);
         if (downloadStop.current === stop) {
            downloadStop.current = undefined;
            setDownloadBusy(false);
         }
      }
   };
   const content = useRef<HTMLDivElement>(null);
   const retryIndex = useRef(false);
   // Rides on one request: the server then keeps the index running despite backups.
   const runNowIndex = useRef(false);
   const [treeReady, setTreeReady] = useState(false);
   const [showFolders, setShowFolders] = useState(false);
   const [height, setHeight] = useState(520);
   const [change, setChange] = useState<ChangeFilter>(comparison?.initialFilter || 'all');
   const comparisonReady = review.query.data?.state === 'ready';
   const [elapsed, setElapsed] = useState(0);
   const opened = useRef(Date.now());
   useEffect(() => {
      const timer = setInterval(() => setElapsed(Math.floor((Date.now() - opened.current) / 1000)), 1000);
      return () => clearInterval(timer);
   }, []);
   useEffect(() => {
      if (!content.current || typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(([entry]) => setHeight(Math.max(120, entry.contentRect.height - 110)));
      observer.observe(content.current);
      return () => observer.disconnect();
   }, []);
   const restore = useRestoreBackup();
   const [assistedFile, setAssistedFile] = useState<FileItem | null>(null);
   const performRestore = (file: FileItem) =>
      restore.mutate(
         { backupId: backup.id, planId, target: '', includes: [file.path], overwrite: 'never', deleteOption: false },
         {
            onSuccess: () => {
               toast.success('Staged restoration started.');
               navigate(`/plan/${planId}`);
               onClose();
            },
            onError: (error) => toast.error(error.message),
            onSettled: () => {
               setSelected(null);
               setAssistedFile(null);
            },
         },
      );
   const navigate = useNavigate();
   useEffect(() => {
      // Only an actual filter change may reset pagination. An initial/no-op
      // debounce can otherwise fire after the user has already changed pages.
      if (search === debouncedSearch) return;
      const timer = setTimeout(() => {
         setDebouncedSearch(search);
         setOffset(0);
      }, 300);
      return () => clearTimeout(timer);
   }, [search, debouncedSearch]);
   const query = useQuery({
      queryKey: ['managed-snapshot-page', backup.id, directory, debouncedSearch, offset, sort, order, comparisonReady, change],
      meta: { retryIndex, runNowIndex },
      queryFn: async ({ signal, meta }) => {
         const retry = consumeRetry(meta!.retryIndex as { current: boolean });
         const runNow = consumeRetry(meta!.runNowIndex as { current: boolean });
         if (comparisonReady) {
            const params = new URLSearchParams({
               view: 'files',
               path: directory,
               search: debouncedSearch,
               offset: String(offset),
               limit: '200',
               sort: sort!,
               order: order!,
               ...(change === 'all' ? {} : { change }),
               ...(!directory && change !== 'all' ? { recursive: 'true' } : {}),
            });
            const value = await snapshotRequest<any>(API_URL, backup.id, `comparison?${params}`, signal);
            setTreeReady(true);
            return {
               ...value,
               snapshotId: value.currentSnapshotId,
               entries: value.entries,
            } as import('../../../utils/managedSnapshotBrowse').ManagedSnapshotPage;
         }
         const result = await fetchManagedSnapshotPage(
            API_URL,
            backup.id,
            {
               path: directory,
               search: debouncedSearch,
               offset,
               limit: 200,
               sort,
               order,
               ...(retry ? { retry: true } : {}),
               ...(runNow ? { runNow: true } : {}),
            },
            signal,
         );
         if (result.status === 'ready') setTreeReady(true);
         return result;
      },
      gcTime: 0,
      staleTime: 30_000,
      retry: false,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      refetchInterval: (state) => (state.state.status !== 'error' && state.state.data?.status === 'indexing' ? state.state.data.retryAfterMs : false),
   });
   const page = query.data?.status === 'ready' ? query.data : null;
   const openDirectory = (value: string) => {
      setShowFolders(false);
      setDirectory(value);
      setOffset(0);
      setSearch('');
      setDebouncedSearch('');
   };
   const changeSort = (value: ManagedSnapshotQuery['sort']) => {
      setSort(value);
      setOrder(sort === value && order === 'asc' ? 'desc' : 'asc');
      setOffset(0);
   };
   const goUp = () => openDirectory(snapshotParent(directory));
   const files = page
      ? directory
         ? [{ isGoUp: true as const, path: '..', name: '..', isDirectory: true as const }, ...page.files]
         : page.files
      : [];
   // Restore selection rows carry two labelled buttons (Include, Exclude).
   const gridColumns = comparison
      ? 'minmax(180px,1fr) 120px 100px 110px 120px'
      : selection
        ? '1fr 120px minmax(100px, auto) 230px'
        : '1fr 120px minmax(100px, auto) 120px';
   const toggleSelection = (file: FileItem, exclude = false) => {
      if (!selection) return;
      const field = exclude ? selection.excludes : selection.includes;
      const updated = field.includes(file.path) ? field.filter((path) => path !== file.path) : [...field, file.path];
      if (updated.length > 1024) {
         toast.error('Select at most 1,024 paths.');
         return;
      }
      selection.onChange(exclude ? selection.includes : updated, exclude ? updated : selection.excludes);
   };
   return (
      <div className={`${classes.snapshotBrowser} ${classes.managedBrowser}`}>
         {comparisonFailureMessage(review.query.data) && (
            <p role="alert" className={`${reviewClasses.alert} ${reviewClasses.inset}`}>
               {comparisonFailureMessage(review.query.data)}
            </p>
         )}
         {(review.query.isError || (review.action.isError && !(review.action.error instanceof BackupPriorityWait))) && (
            <p role="alert" className={`${reviewClasses.alert} ${reviewClasses.inset}`}>
               {review.action.error?.message || review.query.error?.message}
            </p>
         )}

         <SnapshotBrowserToolbar
            search={search}
            onSearchChange={setSearch}
            isLoading={query.isFetching}
            rightContent={
               <div className={classes.mobileSort}>
                  <select aria-label="Sort files" value={sort} onChange={(event) => changeSort(event.target.value as ManagedSnapshotQuery['sort'])}>
                     <option value="name">Name</option>
                     <option value="modifiedAt">Last Modified</option>
                     <option value="size">Size</option>
                  </select>
                  <button
                     aria-label="Reverse file sort"
                     onClick={() => {
                        setOrder((value) => (value === 'asc' ? 'desc' : 'asc'));
                        setOffset(0);
                     }}
                  >
                     {order === 'asc' ? '↑' : '↓'}
                  </button>
               </div>
            }
            leftContent={
               toolbarLeftContent || (
                  <div className={classes.stats}>
                     <Icon type="box" />
                     <strong>backup-{backup.id}</strong> • {formatBytes(backup.totalSize)}
                  </div>
               )
            }
         />
         <div className={classes.managedNavigation}>
            <button
               className={classes.folderToggle}
               disabled={!treeReady}
               aria-expanded={showFolders}
               onClick={() => setShowFolders((value) => !value)}
            >
               Folders
            </button>
            <nav className={reviewClasses.breadcrumbs} aria-label="Snapshot path">
               <button type="button" aria-current={directory ? undefined : 'location'} onClick={() => openDirectory('')}>
                  All files
               </button>
               {directory
                  .split('/')
                  .filter(Boolean)
                  .map((part, index, parts) => (
                     <Fragment key={index}>
                        <span aria-hidden="true">/</span>
                        <button
                           type="button"
                           title={part}
                           aria-current={index === parts.length - 1 ? 'location' : undefined}
                           onClick={() => openDirectory('/' + parts.slice(0, index + 1).join('/'))}
                        >
                           {part}
                        </button>
                     </Fragment>
                  ))}
            </nav>
         </div>
         {comparison?.enabled && (
            <div className={reviewClasses.comparison}>
               <span className={reviewClasses.comparisonStatus}>
                  {comparisonReady ? (
                     <>
                        Compared with <code>{review.query.data?.previousSnapshotId}</code>
                     </>
                  ) : review.query.data?.state === 'preparing' ? (
                     `Comparing snapshots · ${review.query.data.processedEntries?.toLocaleString() || 0} metadata entries · ${Math.floor((review.query.data.elapsedMs || 0) / 1000)}s`
                  ) : review.query.data?.previousSnapshotId ? (
                     <>
                        Selected previous snapshot: <code>{review.query.data.previousSnapshotId}</code>
                     </>
                  ) : (
                     'Not compared'
                  )}
               </span>
               {review.query.data?.state === 'preparing' ? (
                  <button type="button" disabled={review.action.isPending} onClick={() => review.action.mutate('cancel')}>
                     Cancel comparison
                  </button>
               ) : (
                  <button type="button" disabled={review.action.isPending} onClick={() => review.action.mutate('start')}>
                     {review.query.data?.state === 'failed' ? 'Retry comparison' : 'Compare with previous'}
                  </button>
               )}
               <label>
                  Changes{' '}
                  <select
                     aria-label="Filter changes"
                     disabled={!comparisonReady}
                     value={change}
                     onChange={(event) => {
                        setChange(event.target.value as ChangeFilter);
                        setOffset(0);
                     }}
                  >
                     {['all', 'added', 'modified', 'unchanged', 'deleted'].map((value) => (
                        <option key={value} value={value}>
                           {value[0].toUpperCase() + value.slice(1)}
                        </option>
                     ))}
                  </select>
               </label>
               {review.action.error instanceof BackupPriorityWait ? (
                  <span role="status">
                     {review.action.error.message}{' '}
                     <button type="button" disabled={review.action.isPending} onClick={() => review.action.mutate('run-now')}>
                        Run now
                     </button>
                  </span>
               ) : (
                  (review.query.isError || review.action.isError) && <span role="alert">Comparison unavailable. Ordinary browsing is available.</span>
               )}
               {change === 'deleted' && comparisonReady && (
                  <div className={reviewClasses.historicalNote}>
                     <strong>Historical results from the previous snapshot. Restore is unavailable here.</strong>
                     <button type="button" onClick={() => comparison.onPrevious?.(review.query.data!.previousBackupId!)}>
                        Browse previous snapshot
                     </button>
                  </div>
               )}
            </div>
         )}
         {selection && <RestoreSelectionBar includes={selection.includes} excludes={selection.excludes} onChange={selection.onChange} />}
         <div className={`${classes.browserContent} ${classes.managedContent} ${showFolders ? classes.showFolders : ''}`}>
            {treeReady && (
               <ManagedSnapshotDirectories key={backup.id} backupId={backup.id} selectedFolder={directory} onDirectoryClick={openDirectory} />
            )}
            <div className={`${classes.content} styled__scrollbar`} ref={content}>
               {query.isError ? (
                  <div className={classes.errorState} role="alert">
                     <p>{query.error.message}</p>
                     <button
                        onClick={() => {
                           retryIndex.current = true;
                           void query.refetch();
                        }}
                     >
                        Retry indexing
                     </button>
                  </div>
               ) : !page ? (
                  <div className={classes.loadingState} role="status">
                     <Icon type="loading" size={24} />
                     <p>
                        {query.data?.status === 'indexing' && query.data.held
                           ? 'Waiting for a backup or replication on the same storage server to finish…'
                           : query.data?.status === 'indexing'
                             ? 'Indexing snapshot metadata…'
                             : 'Loading snapshot metadata…'}
                     </p>
                     {query.data?.status === 'indexing' && query.data.held && (
                        <>
                           <small>Backups come first: indexing starts once the storage server is free.</small>
                           <button
                              type="button"
                              onClick={() => {
                                 runNowIndex.current = true;
                                 void query.refetch();
                              }}
                           >
                              Run now
                           </button>
                        </>
                     )}
                     {query.data?.status === 'indexing' && !query.data.held && (
                        <small>
                           {(query.data as { indexedEntries?: number })?.indexedEntries?.toLocaleString() || '0'} entries indexed ·{' '}
                           {Math.floor(((query.data as { elapsedMs?: number })?.elapsedMs || elapsed * 1000) / 1000)}s elapsed
                        </small>
                     )}
                     <small>You can close this view and return while indexing finishes.</small>
                  </div>
               ) : (
                  <>
                     <SnapshotBrowserFileList
                        files={files}
                        selectedFolder={directory}
                        height={height}
                        itemSize={isMobile() ? 65 : 46}
                        gridTemplateColumns={gridColumns}
                        isLoading={query.isFetching}
                        headerContent={
                           <>
                              <button onClick={() => changeSort('name')}>Name {sort === 'name' ? (order === 'asc' ? '↑' : '↓') : ''}</button>
                              <button onClick={() => changeSort('modifiedAt')}>Last modified</button>
                              <button onClick={() => changeSort('size')}>Size</button>
                              {comparison && <div>Change status</div>}
                              <div>Actions</div>
                           </>
                        }
                        renderRow={({ index, style }) => (
                           <SnapshotViewerFile
                              style={style}
                              file={files[index]}
                              gridColumns={gridColumns}
                              onGoUp={goUp}
                              onDirectoryClick={openDirectory}
                              onRestore={selection ? (file) => toggleSelection(file) : setSelected}
                              showRestoreAction={!selection}
                              changeStatus={comparison ? (files[index] as FileItem & { change?: string }).change || 'not-compared' : undefined}
                              historical={change === 'deleted' && comparisonReady}
                              renderFileActions={
                                 selection
                                    ? (file) => {
                                         const state = includeState(selection.includes, file.path);
                                         const excluded = selection.excludes.includes(file.path);
                                         return (
                                            <>
                                               <button
                                                  type="button"
                                                  className={classes.selectAction}
                                                  aria-pressed={state === 'included'}
                                                  disabled={state === 'parent'}
                                                  title={state === 'parent' ? 'A parent directory is included, so this is restored too.' : undefined}
                                                  onClick={() => toggleSelection(file)}
                                               >
                                                  {state === 'included' ? '✓ Included' : state === 'parent' ? 'Included via parent' : 'Include'}
                                               </button>
                                               <button
                                                  type="button"
                                                  className={`${classes.selectAction} ${classes.selectActionExclude}`}
                                                  aria-pressed={excluded}
                                                  onClick={() => toggleSelection(file, true)}
                                               >
                                                  {excluded ? '✓ Excluded' : 'Exclude'}
                                               </button>
                                            </>
                                         );
                                      }
                                    : (file) => (
                                         <button
                                            type="button"
                                            aria-label={'Download ' + file.name}
                                            onClick={(event) => {
                                               event.stopPropagation();
                                               setDownloadError('');
                                               setDownloadSelection(file);
                                            }}
                                         >
                                            <Icon type="download" size={16} />
                                         </button>
                                      )
                              }
                           />
                        )}
                     />
                     <div aria-label="Snapshot pages" className={classes.managedPages}>
                        <button disabled={!offset || query.isFetching} onClick={() => setOffset(Math.max(0, offset - 200))}>
                           Previous
                        </button>
                        <span>
                           {page.total ? `${offset + 1}–${offset + page.files.length} of ${page.total.toLocaleString()}` : 'No matching files'} •{' '}
                           {page.entries.toLocaleString()} snapshot entries
                        </span>
                        <button disabled={page.nextOffset === null || query.isFetching} onClick={() => setOffset(page.nextOffset!)}>
                           Next
                        </button>
                     </div>
                  </>
               )}
            </div>
         </div>
         {downloadSelection && !selection && (
            <ActionModal
               title={downloadSelection.isDirectory ? 'Download Directory as TAR' : 'Download File'}
               closeModal={closeDownload}
               errorMessage={downloadError}
               message={
                  <>
                     <p>{downloadSelection.path}</p>
                     <p>
                        {downloadSelection.isDirectory
                           ? 'Only the selected directory contents are streamed as a TAR archive. Extended attributes it cannot carry exactly, such as binary values or SELinux labels, are left out.'
                           : 'Only the selected regular file is streamed in its original format.'}{' '}
                        Your browser reports transfer progress. This standard transfer does not support resume. Full-snapshot Reliable Download
                        remains available from the backup menu.
                     </p>
                  </>
               }
               primaryAction={{ title: 'Download', type: 'default', isPending: downloadBusy, action: downloadItem }}
               secondaryAction={{ title: 'Close', action: closeDownload }}
            />
         )}
         {assistedFile && (
            <Modal title="Review recovery source" width="700px" closeModal={() => setAssistedFile(null)}>
               <AssistedRecovery
                  planId={planId}
                  backupId={backup.id}
                  initialIncludes={[assistedFile.path]}
                  policy={recoveryPolicy}
                  onPrimaryReady={() => performRestore(assistedFile)}
               />
            </Modal>
         )}
         {selected && !selection && (
            <ActionModal
               title={`Restore ${selected.isDirectory ? 'Directory' : 'File'}`}
               width="600px"
               message={
                  <>
                     <p>{selected.path}</p>
                     <p>Restore into a new private staging workspace on the {APP_NAME} server. The remote source is never modified.</p>
                  </>
               }
               closeModal={() => setSelected(null)}
               primaryAction={{
                  title: 'Restore to staging',
                  type: 'default',
                  isPending: restore.isPending,
                  action: () => {
                     if (assisted) {
                        setAssistedFile(selected);
                        setSelected(null);
                     } else performRestore(selected);
                  },
               }}
            />
         )}
      </div>
   );
}
