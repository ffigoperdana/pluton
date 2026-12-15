# Scheduled runs of an offline Agent

A Managed Agent plan's scheduled run that the server cannot hand to the Agent
is now a **failed** backup in the plan history. Before this change it was only
logged on the server (`remote_backup_not_queued`): no history row, no
`backup.failed` notification, and the plan looked as if it had no schedule.

## What changed

| Before | Now |
| --- | --- |
| Agent offline at the scheduled minute (no heartbeat within `AGENT_OFFLINE_TIMEOUT_SECONDS` and no live command lease): the run was refused and only logged. | The server waits one offline timeout (`AGENT_OFFLINE_TIMEOUT_SECONDS`, default 90 seconds) and tries once more. If the Agent is back, the run is queued as usual. If it is still offline, a failed backup is recorded with code `scheduled-dispatch/agent-offline`. |
| Agent revoked, or no Agent enrolled for the source: refused and logged. | A failed backup with `scheduled-dispatch/agent-unavailable`, at once. |
| Any other refusal before dispatch (Agent too old for the plan, Source Access refusal, repository binding missing): refused and logged. | A failed backup with `scheduled-dispatch/scheduled-run-refused`. Its text ends with the server's reason, for example `Reason: Update the Agent before using Backup Exclusions (capability v1 required).` |
| The `agent.offline` notification said scheduled backups wait in the queue and are never reported as failed. | It says a scheduled backup that comes due while the Agent is offline is recorded as failed and runs again at its next scheduled time. |

Not a failure, unchanged:

- A paused plan: its tick does nothing. This is checked before any validation,
  so a paused plan of an offline Agent records nothing either.
- A plan that already has a backup in progress.
- An Agent busy with another command (a live lease): the run is queued behind
  it, as described in [AGENT_LONG_BACKUPS.md](AGENT_LONG_BACKUPS.md).
- **Backup Now** of an offline Agent still answers `409 Remote agent is not
  available.` and records nothing: the user sees the refusal directly.

## The failed row

| Field | Value |
| --- | --- |
| `title` | `Scheduled backup not started` |
| `status`, `success`, `in_progress` | `failed`, false, false |
| `error_msg` | A closed message from `remoteBackupDiagnostics.ts`, ending with `(scheduled-dispatch/<code>).` |
| `progress_stats.sourceFailure` | `{ failureStage: 'scheduled-dispatch', failureCode: <code> }`, so the error dialog shows the code and links Agent troubleshooting |
| `progress_stats.missedScheduledRuns` | How many consecutive scheduled runs this row stands for |

No command is created, nothing reaches the Agent, and no repository is touched.
The row has no snapshot, so **Remove** of failed history applies to it as to
any failed run. Failover never starts from it: `scheduled-dispatch` is not an
eligible failover stage.

## One row per outage

An Agent that stays offline for a weekend would otherwise add one failed row,
and send one notification, for every scheduled slot of every plan. When the
plan's newest backup is already a `scheduled-dispatch` failure with the same
message, the next refusal updates that row instead: `ended_at` moves to the
latest refusal, `missedScheduledRuns` grows, and the description reads
`N consecutive scheduled runs did not start; the Date column shows the latest.`
The first refusal is the only one that notifies. Any other newest run (a
completed or failed real backup) or a different reason starts a new row.

## Notifications

The row is inserted as terminal, so the existing `notification_backup_created`
trigger makes it a ready `backup.failed` source for the durable Webhook and SMTP
outbox. Its payload carries `error.category` `agent-offline`, `agent-unavailable`
or `scheduled-run-refused` (closed categories in `terminalPayload.ts`), and the
email explains it in plain language with the Agent troubleshooting steps
(`problemExplanations.ts`). The plan's legacy notification settings (Advanced →
Notification) send the failure too, through `BackupEventService.onFailureRecorded`;
that email finds the same explanation from the recorded error text.

## Limits

- The wait for an offline Agent is an in-memory timer. A server restart during
  those 90 seconds loses it; the next scheduled tick behaves normally.
- While a wait is pending, another tick of the same plan does not start a
  second wait.
- Runs missed while the server itself was down are still not replayed (see
  [BACKUP_SCHEDULER_TIMEZONE.md](BACKUP_SCHEDULER_TIMEZONE.md)).

## Source trace

`backend/src/services/RemoteBackupService.ts` (`queueScheduledBackup`,
`recordRefusedSchedule`, `getCapableAgent`, `AgentUnavailableError`,
`PlanBackupActiveError`), `backend/src/utils/remoteBackupDiagnostics.ts`
(`scheduledDispatchFailure`), `backend/src/stores/BackupStore.ts`
(`latestPlanBackup`), `backend/src/services/events/BackupEventService.ts`
(`onFailureRecorded`).
