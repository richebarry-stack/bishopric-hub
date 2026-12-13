-- Order of announcements within a sacrament meeting, set by the up/down buttons.
-- Rows without a position (all of them until a meeting is next saved) keep id order.
ALTER TABLE sacrament_announcements ADD COLUMN position INTEGER;
