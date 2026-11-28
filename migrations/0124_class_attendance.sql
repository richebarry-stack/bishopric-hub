-- Not Attending Classes page: household contact details from LCR's saved ordinances
-- report, and each member's last Sunday marked present in any class or quorum (from
-- LCR's Class and Quorum Attendance report, which only goes back about 9 months).
ALTER TABLE ward_members ADD COLUMN address_street1 TEXT;
ALTER TABLE ward_members ADD COLUMN address_street2 TEXT;
ALTER TABLE ward_members ADD COLUMN address_city TEXT;
ALTER TABLE ward_members ADD COLUMN address_state TEXT;
ALTER TABLE ward_members ADD COLUMN address_postal TEXT;
ALTER TABLE ward_members ADD COLUMN phone TEXT;
-- Latest YYYY-MM-DD marked present; never moves backward when old months drop out of LCR.
ALTER TABLE ward_members ADD COLUMN class_last_present TEXT;
-- When this member last appeared on LCR's class and quorum rolls.
ALTER TABLE ward_members ADD COLUMN class_roll_synced_at TEXT;
ALTER TABLE lcr_sync_runs ADD COLUMN attendance_matched INTEGER;
ALTER TABLE lcr_sync_runs ADD COLUMN attendance_unmatched TEXT;
