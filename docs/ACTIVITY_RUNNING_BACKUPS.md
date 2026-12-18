# Activity: backups in progress

Follow-up to [BACKUP_PRIORITY.md](BACKUP_PRIORITY.md) and
[ACTIVITY_REPLICATION_QUEUE.md](ACTIVITY_REPLICATION_QUEUE.md).

## 1. Symptom

The Activity panel listed the long server reads, the replication queue and exports, but no backup.
While a long Agent backup ran (hours for a large file share), the button could read plain
**Activity**, and the only sign of the backup was its plan page. To see which backups ran or waited
for their Agent, an operator had to open every plan. The reads in **Server work** said _Waiting for
backup_ without showing which backup they waited for.

## 2. Change

### API

`GET /api/activity` adds `backups` next to `items` and `replication`:

```json
{ "success": true, "result": { "items": [], "replication": [], "backups": [
  { "backupId": "backup-07", "plan": { "id": "plan-07", "name": "Example filestore" },
    "source": "app-01", "local": false, "state": "running", "stage": "backing-up",
    "attempt": 1, "files": 24376, "bytes": 25459520000,
    "totalFiles": 24376, "totalBytes": 25459520000, "elapsedMs": 240000 }
] } }
```

- One entry per backup row still in progress (`inProgress = 1`), however old, as on the plan page:
  an Agent upload can run for days. At most 50, oldest first (by start, else creation), then
  running ones before queued ones.
- `state`: `queued` while the backup waits for its Agent (status `queued`), else `running`.
- `stage`: the Agent lifecycle stage the plan page shows (`preparing-backup` … `cleanup`, or a legacy
  `lifecycleStage` mapped the same way), `queued` while queued, else `backing-up`. A stage the
  panel does not know is reported as `backing-up`.
- `source`: the Agent's name (else its hostname) for an Agent backup; `null` with `local: true` for a
  backup this server runs, and `null` for an unknown or unreadable device.
- `plan`: `{ id, name }`, the title or else the ID; `null` when the plan is gone.
- Counters from the last progress report, `0` when missing, negative, not finite (floored);
  `attempt` at least 1; `elapsedMs` since start (else creation), never negative.
- No source configuration, include or exclude path, storage path, command ID, error text or
  diagnostics: the store reads only the columns above, and the service copies only these fields.
- When the backups cannot be read, `backups` is `null` and the rest of the answer still comes
  (no error text is passed on).

Read only. A backup is followed and cancelled from its plan page as before; no new mutation route.

Code: `BackupStore.listInProgress`, `inProgressStage` in `utils/remoteBackupProgress.ts` (shared with
the plan page projection), `ServerActivityService.runningBackups`, `routes/activity.ts`,
`createApp.ts` (the backup and device stores).

### Panel

- A **Backups** section first, before **Server work**, five backups per page. Each row: plan name, a
  pill (_Running_, _Queued_), the Agent (or _This server_), the backup ID, how long it has run, the
  stage in the plan page's words with files and bytes processed once reported, and the attempt when
  retried. **Open plan** links to the plan page. No button.
- The hint says the long reads below wait for a backup on the same storage server, and that a
  backup is followed or cancelled from its plan.
- _No backup is running._ when none; an alert when the server could not read them; nothing when
  an older server sends no `backups`.
- The summary has a fifth tile, _N backups running_ (with _, N queued_). The tiles now wrap
  (`repeat(auto-fit, minmax(104px, 1fr))`).
- The Activity button counts running backups with the other running work (`· N running`), and a
  backup queued for its Agent with the plans queued for replication (`· N queued`).
- Validated like the rest of the panel: at most 100 entries, known stages and states only, bounded
  texts and non-negative integer counters; an entry that does not match refuses the whole answer.

## 3. Limitations

- A row stuck in progress after a crash is listed until the startup recovery or a cancel closes it,
  as on the plan page.
- `files` and `bytes` are the last progress the Agent reported to the backup row. A backup this
  server runs keeps its live progress outside that row, so its row shows the stage only (the plan
  page still shows its progress). The total size of the source is not known before the backup
  finishes, so there is no percentage.
- The list is polled with the panel (every 15 s, 3 s while open); it is not a live stream.

## 4. Validation

| Check | Result |
| --- | --- |
| `BackupStoreInProgress.test.ts` | Only rows in progress (not finished, not `NULL`); order by start or creation, then ID; only the projected columns (no storage path, source configuration or error text); the limit |
| `ServerActivityService.test.ts` | Plan, Agent, stage and counters; running before queued; local backup without a device lookup; hostname fallback, unknown and failing device; legacy and unknown stages; sanitized counters and elapsed time; plans and devices looked up once; no private field; store failure passed through; empty without a source |
| `routes/activity.test.ts` | `backups` in the answer; `null` without the reason when the backups fail; not called without authentication |
| Frontend `serverActivity.test.ts` | Contract accepted, refused, `null` and missing; every stage; inclusive bounds; one request for all three lists |
| Frontend `activityPanel.test.ts` | Rows, pills, Agent and local source, stage words, counters, attempt, plan links, no button or request; button and summary counts; section order; unknown plan and source; paging; none, older server, unreadable, unverified |

## 5. Deployment

Server and frontend, no migration, no Agent update, no `.env` or Compose change. Rollback: redeploy
the previous image.
