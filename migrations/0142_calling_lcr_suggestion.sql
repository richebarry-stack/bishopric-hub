-- LCR review no longer moves Calling Pipeline statuses itself. It saves the status LCR
-- shows here, and the bishopric accepts or dismisses it on the pipeline page.
-- 'Released in LCR' on a Calling entry means LCR shows the person released with no
-- release entry tracked; accepting it adds the Release entry.
ALTER TABLE calling_pipeline ADD COLUMN lcr_suggested_status TEXT;
-- The suggestion last dismissed, so the same one isn't offered again.
ALTER TABLE calling_pipeline ADD COLUMN lcr_dismissed_status TEXT;
