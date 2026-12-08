# Replication: pause and resume per plan, and turns shared between plans

Follow-up to [REPLICATION_TURNS.md](REPLICATION_TURNS.md).

## 1. Symptom

A new plan with replication waited days for its first replica copy. The server has one replication
slot, and a large plan was still on its first copy to the same slow replica (about 10 Mbps). That
plan also had a queued job for every one of its backups (18), because enabling replication queues
all completed backups.

Turns (REPLICATION_TURNS.md) did not help: after a turn the requeued job went behind the other
waiting jobs, but those were mostly the same plan's older jobs, queued before the new plan's job.
Each of them took a 24-hour turn of the same first copy, so the new plan waited until that copy
finished. There was no way to hold one plan back: plan settings cannot change while its jobs are
pending (trigger `managed_replication_plan_binding`), and a running copy could only be failed.

## 2. Change

### Pause and resume

- New table `managed_replication_pauses(plan_id, paused_at)` (migration `0027`). A row means the
  plan's replication is paused. Plan settings, jobs and replicas are untouched, so the guard on
  plan settings does not apply. A trigger removes the row when the plan is deleted.
- `ManagedReplicationStore.listRunnable` and `claim` skip jobs of a paused plan. The jobs stay
  `pending`; new backups of the plan still queue their jobs.
- `ManagedReplicationService.pausePlan` records the pause and stops the plan's running copy with the
  abort reason `paused`. The job is queued again exactly like the end of a turn (`requeue`), so
  Restic's recorded data is kept and nothing is marked failed. It is logged as
  `managed_replication_job_paused`.
- A copy whose destination is not `ready` is not interrupted while it initializes the destination.
  The pause is checked again when the destination is bound (`bindRepository`), so that job stops
  before `restic copy` starts.
- `resumePlan` removes the row and ticks the queue.
- API: `POST /api/plans/:id/action/replication-pause` and `.../replication-resume`, same
  authentication as the other plan actions. Pause requires a Managed Agent backup plan with
  replication enabled and no active replica promotion (409 otherwise). Resume works for any
  existing plan, so a pause can be lifted after replication was turned off. `GET /api/plans/:id`
  adds `replicationPausedAt`.
- A replica promotion is refused while the plan's replication is paused, because it waits for the
  plan's copies to catch up.
- While paused with copies waiting, `assertPlanIdle` (plan edit, plan removal, removing a
  replication storage) says to resume replication instead of the generic busy message.
- UI: the plan's **⋮** menu shows **Pause Replication** or **Resume Replication**, and the title
  shows a **Replication paused** label while paused. Backups are not affected. The Activity panel
  also lists the queue per plan with Pause and Resume
  ([ACTIVITY_REPLICATION_QUEUE.md](ACTIVITY_REPLICATION_QUEUE.md)).

### Turns shared between plans

- `listRunnable` ranks pending jobs within each plan by waiting time and lists every plan's oldest
  job before the second job of any plan (window function, still `LIMIT 100`). A plan with hundreds
  of queued backups cannot fill the list and hide another plan's job.
- The service then orders that list by the time each plan last gave up the slot (turn end or
  pause), oldest first. A turn end or a pause also ends the current tick, so the plan cannot take
  the slot back through another of its own queued jobs. After each 24-hour turn of a large first
  copy, every other plan's waiting job runs first.
- That order is kept in memory: after a restart all plans start equal again.

### Behaviour

| Situation | Before | After |
| --- | --- | --- |
| Plan A on a long first copy, plan B queued later | B waits until A's copy finishes | B runs at A's next turn end, or at once when A is paused |
| Pause while A copies | not possible | A's copy stops and waits as `pending`; B runs next |
| Resume A | n/a | A continues from what Restic recorded |
| Pause while A's destination is initializing | n/a | initialization finishes, then A stops before its copy |
| New backup of a paused plan | n/a | its job is queued and waits |
| Promote replica of a paused plan | n/a | refused until Resume; pausing during a promotion is refused |

## 3. Limitations

- A paused plan's replicas fall behind. Its backups show **Redundancy incomplete** until it is
  resumed and the queue reaches them. Retry on a paused plan only queues the copy.
- While a paused plan still has copies waiting, the existing guards for pending replication keep
  applying, for as long as the pause lasts:
  - the plan cannot be edited or removed;
  - the credentials, settings or type of its primary and replica storages cannot change, which
    affects other plans on the same storage;
  - its waiting backups cannot be deleted;
  - its repository cannot be moved.
  Only the plan edit and removal messages mention the pause.
- Pausing does not make a copy faster. The upload rate to the replica is still the bound.
- A copy stopped by a pause counts as one of its job's 14 turns, like a turn that ran out.
- A pause stops only copies running in this server process (the server runs one).
- The order between plans resets on restart. Do not redeploy while a replication runs: a restart
  can still turn a running job into `uncertain`.
- `docs/api-inventory.json` and `docs/API_COVERAGE_MATRIX.md` are not regenerated:
  `scripts/api-inventory.mjs` already fails on `main` on a route in `routes/activity.ts`.

## 4. Validation

| Check | Result |
| --- | --- |
| `ManagedReplicationService.test.ts` | pass. Pause stops the running copy, requeues it and holds it until Resume, then it completes. Another plan runs while one is paused, and another plan's copy is never stopped. A pause during destination initialization lets it finish, then stops before the copy. After a turn, another plan's job runs before the same plan's other queued job |
| `ManagedReplicationStore.test.ts` | pass. Paused plans are skipped by listing and claim. Pausing twice keeps the first time. Each plan's oldest job is listed before any plan's second job. The pause row goes with the plan. `assertPlanIdle` names the pause |
| `PlanService.test.ts` | pass. Pause only for a Managed Agent plan with replication (409 otherwise), refused during a promotion; 404, 503; resume after replication was turned off; `replicationPausedAt` in the plan |
| `PrimaryPromotion.test.ts` | pass. Promotion refused while paused, allowed after Resume |
| `PlanController.test.ts` | pass. Messages and error statuses |
| Frontend `planReplicationPause.test.ts` | pass. Endpoints, encoding, error, cache refresh |

An independent review traced the other users of `managed_replication_jobs`, the single slot,
notifications, shutdown, the migration and the PWA service worker. Its two bugs (a pause during
initialization never stopped the copy; more than 100 queued jobs of one plan hid other plans) and
the promotion conflict are fixed above.

## 5. Deployment

Server only, with migration `0027` (additive table and trigger). No Agent update, no `.env` or
Compose change. Rollback: redeploy the previous image. The table stays but is ignored, so every
paused plan replicates again.
