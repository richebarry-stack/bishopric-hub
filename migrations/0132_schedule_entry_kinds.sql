-- Hub suggestion #45: "Unavailable" appointments, plus all-day and multi-day
-- appointments on the Bishop / Counselor calendars.
--   kind      'appointment' (default) or 'unavailable' (shown gray and striped)
--   all_day   1 = covers the whole day (start_time/end_time are ignored)
--   end_date  last day of a multi-day entry (NULL = same day as `date`)
ALTER TABLE schedule_entries ADD COLUMN kind TEXT NOT NULL DEFAULT 'appointment';
ALTER TABLE schedule_entries ADD COLUMN all_day INTEGER NOT NULL DEFAULT 0;
ALTER TABLE schedule_entries ADD COLUMN end_date TEXT;
