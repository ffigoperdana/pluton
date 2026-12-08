import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { toast } from 'react-toastify';
import PageHeader from '../../components/common/PageHeader/PageHeader';
import Icon from '../../components/common/Icon/Icon';
import EditPlan from '../../components/Plan/EditPlan/EditPlan';
import PlanLogs from '../../components/Plan/PlanLogs/PlanLogs';
import { useComponentOverride } from '../../context/ComponentOverrideContext';
import PlanStats from '../../components/Plan/PlanStats/PlanStats';
import { usePlanSingleActions } from '../../hooks/usePlanSingleActions';
import classes from './PlanSingle.module.scss';
import NotFound from '../../components/common/NotFound/NotFound';
import PlanPruneModal from '../../components/Plan/PlanPruneModal/PlanPruneModal';
import PlanUnlockModal from '../../components/Plan/PlanUnlockModal/PlanUnlockModal';
import PlanRemoveModal from '../../components/Plan/PlanRemoveModal/PlanRemoveModal';
import PlanProgress from '../../components/Plan/PlanProgress/PlanProgress';
import PlanBackups from '../../components/Plan/PlanBackups/PlanBackups';
import PlanIntegrity from '../../components/Plan/PlanIntegrity/PlanIntegrity';
import PlanRepair from '../../components/Plan/PlanRepair/PlanRepair';
import PlanRelocationModal from '../../components/Plan/PlanRelocation/PlanRelocationModal';
import PlanPromotionModal from '../../components/Plan/PlanPromotion/PlanPromotionModal';
import { useExclusiveMenu } from '../../hooks/useExclusiveMenu';
import { PlanVerifiedResult } from '../..';
import { getBackupIconName } from '../../utils';
import { agentRepositoryCanMove } from '../../utils/agentRepository';
import { useSetPlanReplicationPaused } from '../../services/plans';

const PlanSingle = () => {
   const { open: showMoreOptions, setOpen: setShowMoreOptions, ref: moreOptionsRef } = useExclusiveMenu<HTMLDivElement>();
   const [showIntegrityModal, setShowIntegrityModal] = useState(false);
   const [showRepoRepair, setShowRepoRepair] = useState('');
   const [showRelocationModal, setShowRelocationModal] = useState(false);
   const [showPromotionModal, setShowPromotionModal] = useState(false);
   const replicationPause = useSetPlanReplicationPaused();
   const { id } = useParams();

   const EditPlanModal = useComponentOverride('EditPlan', EditPlan);

   const [searchParams] = useSearchParams();
   const isBackupPending = searchParams.get('pendingbackup') === '1';
   const isRestorePending = searchParams.get('pendingrestore') === '1';

   const {
      showDeleteModal,
      setShowDeleteModal,
      showEditModal,
      setShowEditModal,
      showPruneModal,
      setShowPruneModal,
      showLogsModal,
      setShowLogsModal,
      showUnlockModal,
      setShowUnlockModal,

      plan,
      isLoading,
      refetchPlan,
      activeBackups,
      activeRestores,
      lastBackupItem,
      taskPending,
      planError,
      actionInProgress,
      changeStatus,
      backupNow,
   } = usePlanSingleActions();

   // const errorMessage = planError?.message;
   const errorStatusCode = (planError as Error & { status?: number })?.status;
   if (!id || errorStatusCode === 404) {
      return <NotFound name="Plan" link="/" />;
   } else {
      if (isLoading) {
         return (
            <div className="loadingScreen">
               <Icon size={60} type="loading" />
            </div>
         );
      }

      const { isActive, method, title, description, verified, stats, settings } = plan;
      const prune = settings.prune;
      const snapshotsCount = stats.snapshots?.length || 0;
      const isSync = method === 'sync';
      // Only managed Remote Agent backup plans can move their repository (server enforces it too).
      const remoteManaged = method === 'backup' && plan.sourceType === 'device' && plan.sourceId !== 'main';
      // Move Repository copies SFTP to SFTP only; the server refuses an S3 primary as well.
      const movableRepository = remoteManaged && agentRepositoryCanMove(plan.storage?.type);
      // Stage 4: a managed plan with a replica can promote it to primary (server enforces the rest).
      const promotableReplica = remoteManaged && !!settings.replication?.enabled && (settings.replication?.storages?.length || 0) > 0;
      // docs/REPLICATION_PAUSE.md: a paused plan's replication waits; Resume stays available even
      // when replication was turned off after the pause.
      const replicationPaused = !!plan.replicationPausedAt;
      const replicationPausable = remoteManaged && !!settings.replication?.enabled;
      const toggleReplication = () => {
         const paused = !replicationPaused;
         setShowMoreOptions(false);
         toast.promise(replicationPause.mutateAsync({ id: plan.id, paused }), {
            pending: paused ? 'Pausing replication...' : 'Resuming replication...',
            success: {
               render({ data }: { data?: { message?: string } }) {
                  return data?.message || (paused ? 'Replication paused.' : 'Replication resumed.');
               },
            },
            error: {
               render({ data }: { data?: { message?: string } }) {
                  return `Failed to ${paused ? 'pause' : 'resume'} replication. ${data?.message || 'Unknown Error.'}`;
               },
            },
         });
      };

      return (
         <div className={classes.planSingle}>
            <PageHeader
               title={
                  <>
                     {title}{' '}
                     {description && (
                        <span className={classes.planDescription} data-tooltip-id="appTooltip" data-tooltip-content={description}>
                           <Icon type="note" size={13} />
                        </span>
                     )}
                     {!isActive && (
                        <span className="label warn">
                           <Icon size={14} type={'pause'} color="var(--warning-text-color)" /> Paused
                        </span>
                     )}
                     {replicationPaused && (
                        <span
                           className="label warn"
                           data-tooltip-id="appTooltip"
                           data-tooltip-content="Backups still run. New replica copies wait until replication is resumed."
                        >
                           <Icon size={14} type={'mirrors'} color="var(--warning-text-color)" /> Replication paused
                        </span>
                     )}
                     {verified?.hasError && (
                        <span className={`label error ${classes.planError}`} onClick={() => setShowIntegrityModal(true)}>
                           <Icon size={14} type={'error-circle-filled'} color="var(--error-text-color)" /> Integrity Error
                        </span>
                     )}
                  </>
               }
               pageTitle={title}
               icon={getBackupIconName(method, plan.sourceType)}
               rightSection={
                  <>
                     <div className={classes.planActions}>
                        <button className={classes.actionBtn} onClick={backupNow}>
                           <Icon size={16} type={isSync ? 'reload' : 'backup'} /> {isSync ? 'Sync' : 'Backup'} Now
                        </button>
                        <button className={`${classes.actionBtn} ${!isActive ? classes.actionBtnHighlight : ''}`} onClick={changeStatus}>
                           <Icon size={14} type={isActive ? 'pause' : 'resume'} /> {isActive ? 'Pause' : 'Resume'}
                        </button>
                        <button className={classes.actionBtn} onClick={() => setShowEditModal(true)}>
                           <Icon size={14} type="edit-settings" /> Edit
                        </button>
                        {/* display: contents keeps the menu's existing layout; the ref only scopes outside clicks. */}
                        <div ref={moreOptionsRef} style={{ display: 'contents' }}>
                           <button
                              aria-label="More plan actions"
                              aria-expanded={showMoreOptions}
                              className={`${classes.actionBtn} ${classes.actionMoreBtn}`}
                              onClick={() => setShowMoreOptions(!showMoreOptions)}
                           >
                              <Icon size={14} type="dots-vertical" />
                           </button>

                           {showMoreOptions && (
                              <ul className={classes.moreOptions}>
                                 <li
                                    className={classes.actionBtn}
                                    onClick={() => {
                                       setShowPruneModal(true);
                                       setShowMoreOptions(false);
                                    }}
                                 >
                                    <Icon size={14} type="prune" /> Clean Up
                                 </li>
                                 {!isSync && (
                                    <li
                                       className={classes.actionBtn}
                                       onClick={() => {
                                          setShowUnlockModal(true);
                                          setShowMoreOptions(false);
                                       }}
                                    >
                                       <Icon size={14} type="unlock" /> Unlock
                                    </li>
                                 )}
                                 <li
                                    className={classes.actionBtn}
                                    onClick={() => {
                                       setShowIntegrityModal(true);
                                       setShowMoreOptions(false);
                                    }}
                                 >
                                    <Icon size={14} type="integrity" /> Check Integrity
                                 </li>
                                 <li
                                    className={classes.actionBtn}
                                    onClick={() => {
                                       setShowLogsModal(true);
                                       setShowMoreOptions(false);
                                    }}
                                 >
                                    <Icon size={14} type="logs" /> View Logs
                                 </li>
                                 {movableRepository && (
                                    <li
                                       className={classes.actionBtn}
                                       onClick={() => {
                                          setShowRelocationModal(true);
                                          setShowMoreOptions(false);
                                       }}
                                    >
                                       <Icon size={14} type="arrow-right" /> Move Repository
                                    </li>
                                 )}
                                 {promotableReplica && (
                                    <li
                                       className={classes.actionBtn}
                                       onClick={() => {
                                          setShowPromotionModal(true);
                                          setShowMoreOptions(false);
                                       }}
                                    >
                                       <Icon size={14} type="mirrors" /> Promote Replica
                                    </li>
                                 )}
                                 {(replicationPausable || replicationPaused) && (
                                    <li className={classes.actionBtn} onClick={toggleReplication}>
                                       <Icon size={14} type={replicationPaused ? 'resume' : 'pause'} />{' '}
                                       {replicationPaused ? 'Resume Replication' : 'Pause Replication'}
                                    </li>
                                 )}
                                 <li
                                    className={classes.actionBtn}
                                    onClick={() => {
                                       setShowDeleteModal(true);
                                       setShowMoreOptions(false);
                                    }}
                                 >
                                    <Icon size={14} type="trash" /> Remove
                                 </li>
                              </ul>
                           )}
                        </div>
                     </div>
                  </>
               }
            />
            <div className={classes.planContent}>
               <PlanStats
                  plan={plan}
                  isSync={isSync}
                  lastBackupItem={lastBackupItem}
                  storageAction={
                     remoteManaged ? (
                        <button
                           type="button"
                           aria-label="Move repository to another Storage"
                           data-tooltip-id="htmlToolTip"
                           data-tooltip-content="Move repository to another Storage"
                           onClick={() => setShowRelocationModal(true)}
                        >
                           <Icon size={12} type="arrow-right" />
                        </button>
                     ) : undefined
                  }
               />
               <PlanProgress
                  plan={plan}
                  isBackupPending={isBackupPending}
                  isRestorePending={isRestorePending}
                  activeBackups={activeBackups}
                  activeRestores={activeRestores}
                  refetchPlan={refetchPlan}
               />
               <PlanBackups plan={plan} />
            </div>

            {/* Action Modals */}
            {showRelocationModal && (
               <PlanRelocationModal
                  planId={id}
                  planTitle={title}
                  currentPath={plan.storagePath || ''}
                  close={() => setShowRelocationModal(false)}
                  onBindingChanged={refetchPlan}
               />
            )}
            {showPromotionModal && (
               <PlanPromotionModal
                  planId={id}
                  primaryName={plan.storage?.name || 'the current primary'}
                  close={() => setShowPromotionModal(false)}
                  onBindingChanged={refetchPlan}
               />
            )}
            {showPruneModal && (
               <PlanPruneModal
                  planId={id}
                  method={plan.method}
                  prune={prune}
                  snapshotsCount={snapshotsCount}
                  taskPending={taskPending}
                  close={() => setShowPruneModal(false)}
               />
            )}
            {showIntegrityModal && !isSync && (
               <PlanIntegrity
                  planId={plan.id}
                  taskPending={taskPending}
                  verificationData={plan.verified}
                  storage={plan.storage}
                  replicationStorages={plan.settings.replication?.enabled ? plan.settings.replication.storages : []}
                  onClose={() => setShowIntegrityModal(false)}
                  onRepairOpen={(replicationId) => {
                     setShowIntegrityModal(false);
                     setShowRepoRepair(replicationId);
                  }}
               />
            )}
            {showRepoRepair && !isSync && (
               <PlanRepair
                  planId={id}
                  errorType={
                     (plan.verified?.result[showRepoRepair as keyof typeof plan.verified.result] as PlanVerifiedResult)?.errorType || 'unknown'
                  }
                  onClose={() => setShowRepoRepair('')}
                  onOpenIntegrity={() => setShowIntegrityModal(true)}
               />
            )}
            {showDeleteModal && (
               <PlanRemoveModal planId={id} taskPending={taskPending} actionInProgress={actionInProgress} close={() => setShowDeleteModal(false)} />
            )}
            {showUnlockModal && <PlanUnlockModal planId={id} taskPending={taskPending} close={() => setShowUnlockModal(false)} />}
            {showEditModal && <EditPlanModal plan={plan} close={() => setShowEditModal(false)} />}
            {showLogsModal && <PlanLogs planId={id} planMethod={plan.method} sourceType={plan.sourceType} close={() => setShowLogsModal(false)} />}
         </div>
      );
   }
};

export default PlanSingle;
