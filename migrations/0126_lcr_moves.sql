-- People from LCR's Members Moved In / Moved Out reports already added to a bishopric
-- meeting's Move-ins or Move-outs list, so the nightly sync adds each move only once.
CREATE TABLE IF NOT EXISTS lcr_move_log (
  move_key TEXT PRIMARY KEY, -- "move_in|Last, First|YYYY-MM-DD"
  meeting_date TEXT,
  logged_at TEXT NOT NULL
);
ALTER TABLE lcr_sync_runs ADD COLUMN moves_added TEXT;
