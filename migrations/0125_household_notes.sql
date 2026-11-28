-- Not Attending Classes: a note per household, and households the bishopric has chosen
-- to leave off the list (hidden until restored). Keyed by LCR's head-of-house name.
CREATE TABLE IF NOT EXISTS attendance_household_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  household_key TEXT NOT NULL UNIQUE,
  note TEXT NOT NULL DEFAULT '',
  ignored INTEGER NOT NULL DEFAULT 0,
  ignore_reason TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  updated_at TEXT,
  updated_by TEXT
);
