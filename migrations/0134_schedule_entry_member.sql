-- Optional "With" person on a Bishop / Counselor appointment: the ward member the
-- appointment is with. Youth Interviews sync from it (as well as from names typed
-- in the title).
ALTER TABLE schedule_entries ADD COLUMN ward_member_id INTEGER;
