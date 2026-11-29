-- Bishopric meeting assignment rotation: the role (LCR calling, or High Councilor) behind
-- each assignment's name, so the name follows the calling to whoever holds it next.
ALTER TABLE bishopric_meetings ADD COLUMN opening_prayer_role TEXT;
ALTER TABLE bishopric_meetings ADD COLUMN closing_prayer_role TEXT;
ALTER TABLE bishopric_meetings ADD COLUMN handbook_training_role TEXT;
