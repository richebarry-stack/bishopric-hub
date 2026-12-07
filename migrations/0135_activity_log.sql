-- Activity log for the Bishopric Dashboard's "This Past Week" card: status changes
-- users (and the hub's syncs) make on callings, interviews, ordinances, babies,
-- missionaries and action items. See shared/activityLog.ts.
-- Rows aren't tied to the record (no foreign key), so deleting a finished entry
-- doesn't erase that it happened.
CREATE TABLE IF NOT EXISTS activity_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  table_name TEXT NOT NULL,
  record_id INTEGER NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT '',
  field TEXT NOT NULL,
  old_value TEXT NOT NULL DEFAULT '',
  new_value TEXT NOT NULL DEFAULT '',
  changed_at TEXT NOT NULL,
  changed_by TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_activity_log_changed_at ON activity_log(changed_at);

-- Calling Pipeline history before this point comes from calling_pipeline_history.
INSERT INTO ui_settings (key, value, updated_at)
VALUES ('activity_log_started', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
ON CONFLICT(key) DO NOTHING;
