import AssistedRecovery from '../AssistedRecovery/AssistedRecovery';
import { useMemo, useState } from 'react';
import { useIsFetching, useIsMutating } from '@tanstack/react-query';
import Icon from '../../common/Icon/Icon';
import classes from './RestoreWizard.module.scss';
import RestoreSettingsStep from './RestoreSettingsStep';
import RestorePreviewStep from './RestorePreviewStep';
import RestoreConfirmStep from './RestoreConfirmStep';
import { RestoredFileItem, RestoredItemsStats, RestoreFileItem, RestoreSettings } from '../../../@types/restores';
import { useGetSnapshotFiles } from '../../../services/backups';
import RestoreFileSelectorStep from './RestoreFileSelectorStep';
import { Backup, Plan } from '../../..';
import { restoreSelectionSummary, type StagedRestoreCounts } from '../../../utils/restoreSelection';
import ManagedSnapshotViewer from '../../Plan/SnapshotViewer/ManagedSnapshotViewer';
import AgentHostRestoreConfirm from '../AgentHostRestore/AgentHostRestoreConfirm';
import { useAgentHostRestoreOptions } from '../../../services/restores';

interface RestoreWizardProps {
   backupId: string;
   planId: string;
   deviceId: string;
   planStorage: Plan['storage'];
   mirrors?: Backup['mirrors'];
   stagingOnly?: boolean;
   assisted?: boolean;
   recoveryPolicy?: 'assisted' | 'automatic';
   close: () => void;
}

const RestoreWizard = ({
   backupId,
   planId,
   deviceId,
   mirrors,
   planStorage,
   stagingOnly = false,
   assisted = false,
   recoveryPolicy,
   close,
}: RestoreWizardProps) => {
   const [step, setStep] = useState(1);
   const [primaryReady, setPrimaryReady] = useState(false);
   const [restoreSettings, setRestoreSettings] = useState<RestoreSettings>({
      type: 'original',
      path: '',
      overwrite: stagingOnly ? 'never' : 'always',
      includes: [],
      excludes: [],
      delete: false,
      storageId: undefined,
   });
   const [restorePreview, setRestorePreview] = useState<{
      stats: RestoredItemsStats | null;
      files: RestoredFileItem[];
      truncated?: boolean;
      counts?: StagedRestoreCounts;
   }>({
      stats: null,
      files: [],
   });
   const isFetching = useIsFetching();
   const isMutating = useIsMutating();
   const isLoading = isFetching > 0 || isMutating > 0;
   const { data: snapshotData, error: snapShotError } = useGetSnapshotFiles({ backupId, enabled: !stagingOnly });
   const files: RestoreFileItem[] = snapshotData?.result && Array.isArray(snapshotData.result) ? snapshotData.result : [];
   // docs/AGENT_HOST_RESTORE.md 8.4: the Agent checks space itself, so no server preview.
   const agentHost = stagingOnly && restoreSettings.destination === 'agent-host';
   const hostOptions = useAgentHostRestoreOptions({ backupId, planId, enabled: stagingOnly });

   const snapShotsStats = useMemo(() => {
      const counts = restoreSelectionSummary(files, { includes: new Set(), excludes: new Set() });
      return {
         total_files: counts.totalFiles,
         total_bytes: counts.totalBytes,
      };
   }, [files]);

   if (stagingOnly && assisted && !primaryReady)
      return (
         <div className={classes.restoreWizard}>
            <div className={`${classes.content} ${classes.assistedContent}`}>
               <div className={classes.header}>
                  <h3>
                     <Icon type="restore" size={16} /> Restore Backup
                  </h3>
                  <button aria-label="Close restore wizard" className={classes.close} onClick={() => close()}>
                     <Icon type="close" size={24} />
                  </button>
               </div>
               <div className={classes.assistedBody}>
                  <AssistedRecovery
                     planId={planId}
                     backupId={backupId}
                     policy={recoveryPolicy}
                     requireStart={recoveryPolicy === 'automatic'}
                     onPrimaryReady={() => setPrimaryReady(true)}
                     close={close}
                  />
               </div>
            </div>
         </div>
      );

   return (
      <div className={classes.restoreWizard}>
         <div className={classes.content} style={{ maxWidth: ((step === 2 || step === 3) && 1200) || undefined }}>
            <div className={classes.header}>
               <h3>
                  <Icon type="restore" size={16} /> Restore Backup
               </h3>
               <button aria-label="Close restore wizard" className={classes.close} onClick={() => !isLoading && close()}>
                  <Icon type="close" size={24} />
               </button>
            </div>
            <div className={classes.steps}>
               <ul>
                  <li className={` ${step >= 1 ? classes.stepCurrent : ''}  ${step > 1 ? classes.stepPassed : ''}`}>
                     <span>
                        {step > 1 && <Icon type="check" size={11} />}
                        {step === 1 ? '●' : ''}
                     </span>
                     <i>Settings</i>
                  </li>
                  <li className={` ${step >= 2 ? classes.stepCurrent : ''}  ${step > 2 ? classes.stepPassed : ''}`}>
                     <span>
                        {step > 2 && <Icon type="check" size={11} />}
                        {step === 2 ? '●' : ''}
                     </span>
                     <i>Select Files</i>
                  </li>
                  <li className={` ${step >= 3 ? classes.stepCurrent : ''} ${step > 3 ? classes.stepPassed : ''}`}>
                     <span>
                        {step > 3 && <Icon type="check" size={11} />}
                        {step === 3 ? '●' : ''}
                     </span>
                     <i>Preview</i>
                  </li>
                  <li className={` ${step === 4 ? classes.stepCurrent : ''}`}>
                     <span>{step === 4 && <Icon type="check" size={11} />}</span>
                     <i>Restore</i>
                  </li>
               </ul>
            </div>
            {step === 1 && (
               <RestoreSettingsStep
                  backupId={backupId}
                  planId={planId}
                  deviceId={deviceId}
                  settings={restoreSettings}
                  primaryStorage={planStorage}
                  mirrors={mirrors}
                  stagingOnly={stagingOnly}
                  updateSettings={(settings) => setRestoreSettings(settings)}
                  goNext={() => setStep(2)}
                  close={close}
               />
            )}
            {step === 2 && stagingOnly && (
               <div className={classes.stepContent}>
                  <div className={classes.step} style={{ height: '60vh' }}>
                     <ManagedSnapshotViewer
                        backup={{ id: backupId, totalSize: 0 } as Backup}
                        planId={planId}
                        files={[]}
                        stagingOnly
                        onClose={close}
                        selection={{
                           includes: restoreSettings.includes || [],
                           excludes: restoreSettings.excludes || [],
                           onChange: (includes, excludes) => {
                              setRestoreSettings({ ...restoreSettings, includes, excludes });
                              setRestorePreview({ stats: null, files: [] });
                           },
                        }}
                     />
                  </div>
                  <div className={classes.footer}>
                     <div className={classes.footerLeft}>
                        <button type="button" className={classes.backButton} onClick={() => setStep(1)}>
                           <Icon type="arrow-left" size={14} /> Back
                        </button>
                     </div>
                     <div className={classes.footerRight}>
                        <button type="button" onClick={() => close()}>
                           Cancel
                        </button>
                        <button type="button" onClick={() => setStep(agentHost ? 4 : 3)}>
                           {agentHost ? 'Next: Review Restore on Agent Host' : 'Next: Preview Restore'} <Icon type="arrow-right" size={14} />
                        </button>
                     </div>
                  </div>
               </div>
            )}
            {step === 2 && !stagingOnly && (
               <RestoreFileSelectorStep
                  backupId={backupId}
                  settings={restoreSettings}
                  updateSettings={(settings) => setRestoreSettings(settings as RestoreSettings)}
                  files={files}
                  isLoading={isLoading}
                  errorFetching={snapShotError?.message || null}
                  currentStep={step}
                  goBack={() => step > 0 && setStep(step - 1)}
                  goNext={() => setStep(3)}
                  close={close}
                  method="backup"
               />
            )}
            {step === 3 && (
               <RestorePreviewStep
                  stagingOnly={stagingOnly}
                  backupId={backupId}
                  planId={planId}
                  settings={restoreSettings}
                  preview={restorePreview}
                  updatePreview={(preview) => setRestorePreview(preview)}
                  updateSettings={stagingOnly ? (settings) => setRestoreSettings(settings) : undefined}
                  goBack={() => step > 0 && setStep(step - 1)}
                  goNext={() => setStep(4)}
                  close={close}
               />
            )}
            {step === 4 && agentHost && (
               <div className={classes.stepContent}>
                  <div className={classes.step}>
                     <AgentHostRestoreConfirm
                        backupId={backupId}
                        planId={planId}
                        hostname={hostOptions.data?.agent?.hostname || 'the Agent host'}
                        snapshotId={hostOptions.data?.snapshotId}
                        root={restoreSettings.agentHostRoot || ''}
                        name={restoreSettings.agentHostName || ''}
                        includes={restoreSettings.includes}
                        excludes={restoreSettings.excludes}
                        onDone={close}
                     />
                  </div>
                  <div className={classes.footer}>
                     <div className={classes.footerLeft}>
                        <button type="button" className={classes.backButton} onClick={() => setStep(2)}>
                           <Icon type="arrow-left" size={14} /> Back
                        </button>
                     </div>
                     <div className={classes.footerRight}>
                        <button type="button" onClick={close}>
                           Close
                        </button>
                     </div>
                  </div>
               </div>
            )}
            {step === 4 && !agentHost && (
               <RestoreConfirmStep
                  stagingOnly={stagingOnly}
                  backupId={backupId}
                  planId={planId}
                  settings={restoreSettings}
                  stats={restorePreview.stats}
                  // Staged restores never load the inventory (`files` is empty), so
                  // only the server-validated preview can be counted.
                  selectionCounts={
                     stagingOnly
                        ? undefined
                        : restoreSelectionSummary(files, {
                             includes: new Set(restoreSettings.includes),
                             excludes: new Set(restoreSettings.excludes),
                          })
                  }
                  stagedCounts={stagingOnly ? restorePreview.counts : undefined}
                  snapshotsStats={snapShotsStats}
                  method="backup"
                  goBack={() => step > 0 && setStep(step - 1)}
                  close={close}
               />
            )}
         </div>
      </div>
   );
};

export default RestoreWizard;
