-- Pause and resume server replication per plan (docs/REPLICATION_PAUSE.md). Additive: a row
-- means the plan's replication jobs wait. Its jobs, settings and replicas are not changed.
CREATE TABLE managed_replication_pauses (
 plan_id TEXT PRIMARY KEY NOT NULL,
 paused_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER managed_replication_pause_plan_delete AFTER DELETE ON plans BEGIN
 DELETE FROM managed_replication_pauses WHERE plan_id=OLD.id;
END;
