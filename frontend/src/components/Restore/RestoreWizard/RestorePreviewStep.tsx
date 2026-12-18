import { useEffect } from 'react';
import classes from './RestoreWizard.module.scss';
import { useGetDryRestoreStats } from '../../../services/restores';
import { RestoredFileItem, RestoredItemsStats, RestoreSettings } from '../../../@types/restores';
import RestoredFileBrowser from '../RestoredFileBrowser/RestoredFileBrowser';
import Icon from '../../common/Icon/Icon';
import type { StagedRestoreCounts } from '../../../utils/restoreSelection';

interface RestorePreviewStepProps {
   backupId: string;
   planId: string;
   stagingOnly?: boolean;
   settings: RestoreSettings;
   preview: { stats: RestoredItemsStats | null; files: RestoredFileItem[]; truncated?: boolean; counts?: StagedRestoreCounts };
   nextLabel?: string;
   updatePreview: (preview: RestorePreviewStepProps['preview']) => void;
   /** Staged recovery only: lets the preview turn link skipping on or off. */
   updateSettings?: (settings: RestoreSettings) => void;
   goBack: () => void;
   goNext: () => void;
   close: () => void;
}

const RestorePreviewStep = ({
   backupId,
   planId,
   settings,
   preview,
   nextLabel,
   stagingOnly = false,
   goBack,
   updatePreview,
   updateSettings,
   goNext,
   close,
}: RestorePreviewStepProps) => {
   const restoreStats = preview.stats;
   const restoredFiles = preview.files || [];
   // const [previousSettings, setPreviousSettings] = useState({ type: 'original', path: '', overwrite: 'always' });
   const previousSettings: undefined | RestorePreviewStepProps['settings'] = (window as any)[`pluton-restore-prev-${backupId}-settings`];
   const restoreStatsMutation = useGetDryRestoreStats();

   useEffect(() => {
      if (settings.includes !== previousSettings?.includes || settings.excludes !== previousSettings?.excludes) {
         updatePreview({ files: [], stats: null });
         restoreStatsMutation.reset();
      }
      if (settings.delete !== previousSettings?.delete || !!settings.skipLinks !== !!previousSettings?.skipLinks) {
         updatePreview({ files: [], stats: null });
         restoreStatsMutation.reset();
      }
      if ((settings.type === 'custom' && settings.path) || settings.type === 'original') {
         const settingsChanged =
            previousSettings &&
            (previousSettings.type !== settings.type || previousSettings.path !== settings.path || previousSettings.overwrite !== settings.overwrite);
         console.log('settingsChanged :', settingsChanged, settings, previousSettings);
         if (settingsChanged) {
            updatePreview({ files: [], stats: null });
            restoreStatsMutation.reset();
         }
      }
   }, [settings, previousSettings]);

   const getDryRestoreStats = (current: RestoreSettings = settings) => {
      console.log('restore :', backupId);

      restoreStatsMutation.mutate(
         {
            backupId: backupId,
            planId,
            target: current.type === 'custom' ? current.path : '',
            overwrite: current.overwrite,
            includes: current.includes,
            excludes: current.excludes,
            deleteOption: current.delete,
            storageId: current.storageId,
            replicationId: current.replicationId,
            skipLinks: stagingOnly && current.skipLinks === true,
         },
         {
            onSuccess: (data) => {
               console.log('getDryRestoreStats Data :', data);
               updatePreview({
                  files: data?.result?.files || [],
                  stats: data?.result?.stats || null,
                  truncated: data?.result?.truncated === true,
                  counts: data?.result?.counts,
               });
               (window as any)[`pluton-restore-prev-${backupId}-settings`] = current;
            },
         },
      );
   };

   // Skipping links changes the selection, so the preview is generated again at once.
   const setSkipLinks = (skipLinks: boolean) => {
      const next = { ...settings, skipLinks };
      (window as any)[`pluton-restore-prev-${backupId}-settings`] = next;
      updatePreview({ files: [], stats: null });
      updateSettings?.(next);
      getDryRestoreStats(next);
   };
   const counts = preview.counts;
   const linkCount = (counts?.links || 0) + (counts?.skippedLinks || 0);
   const showLinks = stagingOnly && !!updateSettings && (!!settings.skipLinks || linkCount > 0);

   console.log('[RestorePreviewStep] :', settings, restoreStats);

   return (
      <div className={classes.stepContent}>
         <div className={classes.step}>
            {!restoreStats && (
               <div className={`${classes.preview} ${!restoreStats ? classes.previewEmpty : ''}`}>
                  {restoreStatsMutation.isError && (
                     <div className={classes.previewError}>{restoreStatsMutation.error?.message || 'Failed to Generate Preview'}</div>
                  )}
                  <p>
                     {stagingOnly
                        ? 'Preview the exact snapshot selection. No files are written until you confirm the internal staged restore.'
                        : 'Before proceeding with the restoration, perform a dry run to preview what files will be restored'}
                  </p>
                  <button
                     className={`${classes.previewButton} ${restoreStatsMutation.isPending ? classes.restoreDisabled : ''}`}
                     onClick={() => getDryRestoreStats()}
                     disabled={restoreStatsMutation.isPending}
                  >
                     {restoreStatsMutation.isPending ? (
                        <>
                           <Icon type="loading" size={12} /> Generating Preview...
                        </>
                     ) : (
                        <>
                           <Icon type="eye" size={13} /> Generate Preview
                        </>
                     )}
                  </button>
               </div>
            )}
            {showLinks && (
               <section className={classes.linkNotice} aria-label="Symbolic links">
                  <p>
                     {linkCount > 0 ? (
                        <strong>
                           This selection contains {linkCount.toLocaleString('en-US')} symbolic {linkCount === 1 ? 'link' : 'links'}.
                        </strong>
                     ) : (
                        <strong>Symbolic links are skipped.</strong>
                     )}{' '}
                     A symbolic link only points to another path; it holds no file data. For safety a staged restore stops if a link points outside
                     the restored folder (absolute targets are common in Docker volumes). Skip the links to restore everything else.
                  </p>
                  {!!counts?.linkPaths?.length && (
                     <details>
                        <summary>
                           Where they are
                           {linkCount > counts.linkPaths.length ? ` (first ${counts.linkPaths.length.toLocaleString('en-US')})` : ''}
                        </summary>
                        <ul aria-label="Symbolic link paths">
                           {counts.linkPaths.map((link) => (
                              <li key={link}>
                                 <code>{link}</code>
                              </li>
                           ))}
                        </ul>
                     </details>
                  )}
                  <label>
                     <input
                        type="checkbox"
                        checked={!!settings.skipLinks}
                        disabled={restoreStatsMutation.isPending}
                        onChange={(event) => setSkipLinks(event.target.checked)}
                     />{' '}
                     Skip symbolic links (restore everything else)
                  </label>
                  {settings.skipLinks && (
                     <p role="note">Skipped links will not exist in the staged copy. Recreate any you need by hand from the paths above.</p>
                  )}
               </section>
            )}
            {preview.truncated && (
               <p role="status">Showing the first 5,000 entries. Totals and staged restoration cover the complete validated selection.</p>
            )}
            {restoreStats && <RestoredFileBrowser files={restoredFiles} stats={restoreStats} isPreview={true} />}
         </div>
         <div className={classes.footer}>
            <div className={classes.footerLeft}>
               <button className={classes.backButton} onClick={() => goBack()} disabled={restoreStatsMutation.isPending}>
                  <Icon type="arrow-left" size={14} /> Back
               </button>
            </div>
            <div className={classes.footerRight}>
               <button onClick={() => close()} disabled={restoreStatsMutation.isPending}>
                  Cancel
               </button>
               <button
                  title={!restoreStats ? 'Generate the Preview First' : ''}
                  className={!restoreStats ? classes.restoreDisabled : ''}
                  onClick={() => ((settings.type === 'custom' && settings.path) || settings.type === 'original') && restoreStats && goNext()}
               >
                  {nextLabel || 'Next: Restore Backup'} <Icon type="arrow-right" size={14} />
               </button>
            </div>
         </div>
      </div>
   );
};

export default RestorePreviewStep;
