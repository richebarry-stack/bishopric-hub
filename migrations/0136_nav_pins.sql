-- Pages each user pinned to the top of the sidebar, in order (JSON array of paths).
CREATE TABLE IF NOT EXISTS nav_pins (
  user_id INTEGER PRIMARY KEY,
  paths TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
);
