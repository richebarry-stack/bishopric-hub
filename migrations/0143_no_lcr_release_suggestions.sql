-- Releases are no longer taken from LCR (the hub's calling names often differ from
-- LCR's), so clear any release suggestions the previous sync saved.
UPDATE calling_pipeline SET lcr_suggested_status = NULL
WHERE lcr_suggested_status IN ('12. Released', '13. Release complete', 'Released in LCR');
