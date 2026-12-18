# Backups come first

Long reads that this server runs on a backup repository for a person can load the
storage server as much as a backup. While a MinIO bucket list restored its metadata
from an SFTP repository, a scheduled backup of another plan to the same SFTP server
failed its 30-second repository check (`repository-check-failed`). This document
describes how such reads now give way to backups, and the Activity panel that lists
them.

## What waits for backups

A read is **held** while a managed backup is in progress, or a replication transfer
runs, on the same storage server as the backup it reads.

| Read | Before it starts | When a backup starts while it runs |
| --- | --- | --- |
| MinIO object list (`MinioObjectService`) | not started; the page answers phase `backup-priority` | the running `restic restore` is stopped; rows of finished batches are kept; it continues with the stopped batch once nothing holds it |
| Attachment catalog (`AttachmentCatalogService`) | not started; phase `backup-priority` | the dump stream is stopped and the attempt discarded; it is built again from the start once nothing holds it (the dump is read as one stream) |
| Browse index started by Browse, the MinIO tab or a comparison (`snapshotIndexStatus`, `browsePage`) | not started; the answer carries `held: true` | the build is discarded (`ManagedSnapshotIndexCache.defer`); the next Browse request starts it again, and Restic keeps what it already cached |
| Snapshot comparison (`comparison(..., 'start')`) | refused with 409 `code: 'backup-priority'` | keeps running |
| Prepared Browse index (`PreparedSnapshotIndexService`) | unchanged: waits for any backup or replication | unchanged: preempted and queued again |

Never held: restores, file and object downloads, archive downloads and exports,
Recovery Tests, database restores, and an index that a download or restore waits on
(`readers > 0`). They are what backups are for.

### Same storage server

`storageServer()` in `backend/src/services/BackupPriorityGuard.ts` gives a storage
its server identity: `sftp://<host>:<port>` for an SFTP storage (host lowercased,
port 22 by default), so two SFTP storages on one host count as one server, and
`storage:<id>` for any other storage. Busy storages are the `storageId` of backups
in progress that started within 24 hours (`BackupStore.activeStorageIds`, the same
staleness rule as prepared indexes) and the source and destination storages of
running replication jobs (`ManagedReplicationStore.runningStorageIds`). A backup row
is in progress from the moment it is queued, before its Agent starts, so a read
stops before the Agent checks the repository.

`BackupPriorityGuard.held(...backupIds)` caches busy servers for 2 seconds and server
identities for 60 seconds. An error while reading them counts as held: backups come
first, and **Run now** still starts a read.

### Pausing

Every 5 seconds the guard calls `enforce()` on each participant (MinIO, attachment
catalogs, the recovery service). A participant pauses the reads a backup now holds
and resumes the ones nothing holds any more.

- **MinIO**: each attempt runs in its own `AbortController`, combined with the
  list's cancel signal. Aborting the attempt stops `restic restore` through the
  session signal. The build then deletes rows after the last finished batch
  (`DELETE FROM versions WHERE id > lastId`; the catalog uses `journal_mode=OFF`, so
  there is no rollback), empties the workspace, sets phase `backup-priority` and
  waits. The batch plan is computed again on resume and must have as many batches.
  The list keeps the one build slot while paused.
- **Attachment catalog**: the same attempt signal; the database and directory of
  the attempt are removed, and counters reset.
- **Browse index**: only a build started by Browse polling, without Run now, with no
  reader and not prepared is deferred. A deferred entry reports `missing` and no
  failure until it is removed, so a poll during the stop does not restart it.

### Run now

`runNow=true` on `GET /api/backups/:id/files/page`, `/minio`, `/minio/objects` and
`/attachments`, or `{ "runNow": true }` in the body of `POST /:id/comparison`, starts
a held read, and a read started this way is not paused again. Polls without it do
not undo it.

## Activity

`GET /api/activity` lists what the server reads from repositories apart from
backups: MinIO lists, attachment catalogs, Browse indexes (Browse, prepared, or for
a download or restore), comparisons being prepared, and running replication
transfers (read only). Items carry opaque IDs (`minio:<uuid>`, `attachment:<uuid>`,
`recovery:<32 hex>` derived from the cache key, `replication:<job id>`), a label, a
progress text, the plan name, the backup ID and flags; never a path, binding, key
or credential.

- `POST /api/activity/:id/stop` stops a read. A stopped MinIO list or attachment
  catalog fails as cancelled until retried; a stopped Browse index fails as
  cancelled until **Retry indexing**; a stopped prepared index is not queued again
  (`PreparedSnapshotIndexService.drop`). An index a download or restore waits on
  cannot be stopped (409).
- `POST /api/activity/:id/run-now` lets a MinIO list, attachment catalog or Browse
  index run despite backups.
- Both refuse a query string (400) and answer 404 once the read has finished.
  Every route requires authentication and answers `Cache-Control: private, no-store`.

The floating button (formerly **Exports**) is now **Activity**. It polls every
15 seconds, and every 3 seconds while open, and shows the server reads above the
existing background exports. The same answer also lists the backups in progress,
read only, above the server reads
([ACTIVITY_RUNNING_BACKUPS.md](ACTIVITY_RUNNING_BACKUPS.md)).

## Tests

- `BackupPriorityGuard.test.ts`: server identity, held/not held, replication,
  fail-closed, caching, tick.
- `MinioObjectService.test.ts` ("backups come first"): not started while held, Run
  now, pause at a batch keeping finished batches (only the paused batch is restored
  again and the listing equals an unpaused one), Run now and Stop from the activity
  list, held snapshot index.
- `AttachmentCatalogService.test.ts`: not started while either backup is held, pause
  and rebuild, Run now and Stop.
- `ManagedSnapshotIndexPriority.test.ts`: `building`, `defer`, `stop`, never for a
  build with readers or a prepared build.
- `RemoteRepositoryRecoveryService.test.ts`: held Browse index, Run now, pause and
  rebuild, an index a download waits on, Stop and Run now from the activity list.
- `SnapshotComparisonService.test.ts`: held start and Run now; comparison activity
  and Stop.
- `ServerActivityService.test.ts`, `routes/activity.test.ts`,
  `PreparedSnapshotIndexService.test.ts` (drop), controller and route tests for
  `runNow` and `code: 'backup-priority'`.
- Frontend: parsers, labels, the MinIO view Run now, the Browse transport, the
  comparison wait, and the Activity panel.

Not verified on a real deployment: the time between a backup being queued and a
running Restic restore being stopped through an SFTP session, and the load an
on-demand Browse index puts on an SFTP server.
