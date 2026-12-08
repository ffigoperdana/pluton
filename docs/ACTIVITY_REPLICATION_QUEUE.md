# Activity: the replication queue, with Pause and Resume

Follow-up to [REPLICATION_PAUSE.md](REPLICATION_PAUSE.md).

## 1. Symptom

The Activity panel showed only the replica copy that was running. To see which plans still had
copies waiting, an operator had to open every plan and read its backups' mirror badges. Pausing a
plan's replication needed the plan page's **⋮** menu, so letting a new plan go first meant finding
the plan that held the slot, opening it, pausing it, then finding it again to resume it.

## 2. Change

### API

`GET /api/activity` adds `replication` next to `items`:

```json
{ "success": true, "result": { "items": [], "replication": [
  { "plan": { "id": "plan-02", "name": "Example files" }, "state": "waiting",
    "pending": 2, "running": 0, "uncertain": 0, "position": 1,
    "waitingMs": 3600000, "pausedMs": null, "destinations": ["Replica SFTP"] }
] } }
```

- One entry per plan with a replica copy `pending`, `running` or `uncertain`, and per paused plan
  (even with nothing queued, so it can be resumed). At most 100 plans.
- `state`: `paused` when the plan is paused (even while its copy is still stopping), else
  `copying` with a running copy, else `uncertain` with an uncertain copy, else `waiting`.
- `position`: a waiting plan's place in line, in the order the next tick claims jobs (the same
  `runnable()` order: each plan's oldest job first, plans that gave up the slot last go last). The
  copying plan, paused plans and plans with nothing pending have none.
- `waitingMs`: since the plan's longest-waiting pending job was queued or queued again.
- `destinations`: names of up to four destination storages. No storage ID, path, binding,
  fingerprint or credential.
- Ordered copying, waiting (by position), uncertain, paused.
- When the queue cannot be read, `replication` is `null` and the rest of the list still answers
  (no error text is passed on).

Pause and Resume reuse the plan actions from REPLICATION_PAUSE.md
(`POST /api/plans/:id/action/replication-pause|replication-resume`), with their checks and
messages. No new mutation route.

Code: `ManagedReplicationStore.queueByPlan`, `ManagedReplicationService.queue`,
`ServerActivityService.replicationQueue`, `routes/activity.ts`.

### Panel

- A **Replication queue** section between **Server work** and **Exports**, five plans per page.
  Each row: plan name, a pill (_Copying_, _Next in line_, _#n in line_, _Uncertain_, _Paused_),
  how many copies wait and for how long, the destination storages, and one line on what happens
  next.
- **Pause replication** on a waiting plan pauses at once. On the copying plan it asks first,
  because that copy stops (it continues from its recorded data on Resume). **Resume replication**
  on a paused plan.
- The running replication card in **Server work** also has **Pause replication…**, with the same
  confirmation. It is hidden once the plan is paused.
- An uncertain copy holds the single replication slot, so no other copy runs. The panel names the
  plan and says an administrator must review it.
- The summary has a fourth tile, _plans queued for replication_, and the Activity button adds
  `· N queued` (waiting plans only, not copying or paused ones).
- Responses are validated like the rest of the panel: an entry that does not match the contract
  refuses the whole answer.

## 3. Limitations

- `position` reflects the order at the time of the request. A tick lists the queue once and works
  through it, so a job queued while a copy runs is only placed at the next tick.
- The order between plans is kept in memory (REPLICATION_PAUSE.md): after a restart all plans start
  equal again.
- Failed and cancelled copies are not in the queue; they still need **Retry** from the backup's
  mirror badge.
- The panel shows no Pause for a plan that only has an uncertain copy: pausing would not release
  the slot.

## 4. Validation

| Check | Result |
| --- | --- |
| `ManagedReplicationStore.test.ts` | pass. Per-plan counts of pending, running and uncertain copies; finished copies left out; a paused plan without copies listed; distinct destinations; copying first, then longest waiting; the limit |
| `ManagedReplicationService.test.ts` | pass. Places in line follow the claim order; the copying and paused plans have none; after a turn the other plan is next; listing claims nothing |
| `ServerActivityService.test.ts` | pass. States, order, plan and storage names (each looked up once), a gone plan named by its ID, at most four destinations, no storage ID, path or fingerprint |
| `routes/activity.test.ts` | pass. `replication` in the answer; `null` without the reason when the queue fails; authentication |
| Frontend `serverActivity.test.ts` | pass. Queue contract (accepted, refused, null, missing), one request for both, pause and resume URLs, encoding, refusals |
| Frontend `activityPanel.test.ts` | pass. Rows, pills and counts; Pause at once for a waiting plan, after confirmation for a copying one (row and card); Resume; a refused pause; an unreadable queue; an uncertain copy; an empty queue |

## 5. Deployment

Server and frontend, no migration, no Agent update, no `.env` or Compose change. Rollback: redeploy
the previous image.
