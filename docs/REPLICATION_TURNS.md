# Replication: a 24-hour turn instead of a 24-hour failure

Follow-up to [REPLICATION_PROGRESS_WATCHDOG.md](REPLICATION_PROGRESS_WATCHDOG.md).

## 1. Symptom

The first copy of a plan of about 365 GB stored to an S3/HCP replica failed four times in a row
with `timeout`, each after exactly 24 hours (`durationMs` 86,400,031 to 86,400,115, `step` `copy`,
`signal` `SIGKILL`). Each failure moved the queue to the job of the next backup of the same plan,
and the failed jobs stayed **Failed** until someone clicked Retry. Every backup of the plan showed
**Redundancy incomplete**, and the activity panel showed a running time that never passed 24 hours,
which read as if the copy kept starting over.

## 2. Cause (proven from code)

`ManagedReplicationService.runTick` aborts a job after `REPLICATION_PROGRESS.limitMs` (24 hours) even
while the copy is still moving, and records it as `failed`/`timeout`. Failed jobs are never retried
automatically. The limit exists because replication has one slot for the whole server: without it a
very large first copy would hold every other plan's replication back.

The work itself was not lost. Restic 0.19.1 writes an index file after a pack upload once the
in-memory index is 10 minutes old or holds 50,000 blobs (`MasterIndex.StorePack` →
`saveFullIndex`), and `restic copy` skips every blob already in the destination index
(`dstRepo.LookupBlobSize` in `copyTree`). Each new job therefore continued where the previous one
stopped, losing at most the packs uploaded in the last 10 minutes.

## 3. Change

- **The limit is a turn.** When the turn of a job ends while the copy is still moving, the job is
  queued again (`ManagedReplicationStore.requeue`: `running` → `pending`, owner token and error
  cleared, attempts kept) instead of failing. This applies only when the service's own turn timer
  stopped the job, every child is known to have stopped (not `execution-uncertain` or
  `claim-lost`) and the destination is `ready`. A turn that ends during destination initialization
  stays `uncertain`, as before. The event `managed_replication_job_requeued` is logged with the job
  fields, step and duration.
- **At most 14 turns** (`REPLICATION_PROGRESS.turns`). A job whose 14th turn ends fails with
  `timeout` as before, so a copy that never finishes cannot hold the slot forever.
- **Longest-waiting first.** `listRunnable` orders pending jobs by `updated_at` instead of
  `created_at`. A requeued or retried job waits behind the jobs that were already queued, so other
  plans get the slot between the turns of a long first copy. Nothing else updates a pending job.
  This was not enough when the long plan had older queued jobs of its own; turns are shared per
  plan since [REPLICATION_PAUSE.md](REPLICATION_PAUSE.md).
- **Activity panel.** From the second turn on, a running replication reads _Copying the snapshot to
  its replica, turn N. Each turn runs up to 24 h; data already in the replica is not sent again._
  The elapsed time is still counted from the start of the current turn.

Timeouts reported by the executor itself (the 30-minute fallback when process counters cannot be
read, and short commands) are unchanged: they fail and need Retry.

### Behaviour

| Situation | Before | After |
| --- | --- | --- |
| First copy still moving after 24 hours | `failed`/`timeout`; manual Retry; the next backup's job starts | queued again behind waiting jobs; continues automatically |
| Still not finished after 14 turns | n/a | `failed`/`timeout`; Retry gives one more turn |
| Turn ends during destination initialization | `uncertain` | `uncertain` (unchanged) |
| Copy stops making progress for 10 minutes | `stalled` | `stalled` (unchanged) |
| Retry of a failed job | runs before jobs queued later | waits behind jobs already queued |

## 4. Limitations

- The upload rate to the replica is still the real bound. Turns do not make a copy faster.
- Jobs that already failed with `timeout` before this change stay failed. Retry them once the first
  copy has finished; each then copies only what its snapshot adds.
- Do not redeploy while a replication runs: a restart can still turn a running job into
  `uncertain` (`execution-interrupted`), which holds the queue. This change does not alter restart
  handling.

## 5. Validation

| Check | Result |
| --- | --- |
| `ManagedReplicationService.test.ts`: turn end requeues and the next turn completes (attempts 2); last turn fails as `timeout` without requeue; turn end during initialization stays `uncertain`; an executor timeout still fails | pass |
| `ManagedReplicationStore.test.ts`: only the owner of a running job can requeue; attempts kept; the requeued job waits behind a job queued earlier | pass |
| `ServerActivityService.test.ts`: turn N text from the second turn | pass |
| Replication suites (store, service, activity, progress, integration, S3 primary, failover, promotion) | 8 suites, 167 passed, 1 skipped |
| Backend `tsc --noEmit` | pass |

## 6. Deployment

Server only. No migration, no Agent update, no `.env` or Compose change.
