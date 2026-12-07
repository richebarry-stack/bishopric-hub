-- Calling Pipeline: two new Complete statuses (LCR fully up to date, no more
-- tracking needed), and renumbering so only the side paths 1.5 On hold and
-- 3.5 With stake keep a .5. One CASE per column so no status is renamed twice.
UPDATE calling_pipeline SET status = CASE status
  WHEN '4.5 Call & accepted, handle in class/quorum' THEN '5. Call & accepted, handle in class/quorum'
  WHEN '5. Sustained' THEN '6. Sustained'
  WHEN '6. Set apart' THEN '7. Set apart'
  WHEN '7. In release discussion' THEN '9. In release discussion'
  WHEN '8. Need to release' THEN '10. Need to release'
  WHEN '9. Need to thank at pulpit' THEN '11. Need to thank at pulpit'
  WHEN '10. Released' THEN '12. Released'
  WHEN '11. Declined' THEN '14. Declined'
  ELSE status END;

UPDATE calling_pipeline_history SET
  old_value = CASE old_value
    WHEN '4.5 Call & accepted, handle in class/quorum' THEN '5. Call & accepted, handle in class/quorum'
    WHEN '5. Sustained' THEN '6. Sustained'
    WHEN '6. Set apart' THEN '7. Set apart'
    WHEN '7. In release discussion' THEN '9. In release discussion'
    WHEN '8. Need to release' THEN '10. Need to release'
    WHEN '9. Need to thank at pulpit' THEN '11. Need to thank at pulpit'
    WHEN '10. Released' THEN '12. Released'
    WHEN '11. Declined' THEN '14. Declined'
    ELSE old_value END,
  new_value = CASE new_value
    WHEN '4.5 Call & accepted, handle in class/quorum' THEN '5. Call & accepted, handle in class/quorum'
    WHEN '5. Sustained' THEN '6. Sustained'
    WHEN '6. Set apart' THEN '7. Set apart'
    WHEN '7. In release discussion' THEN '9. In release discussion'
    WHEN '8. Need to release' THEN '10. Need to release'
    WHEN '9. Need to thank at pulpit' THEN '11. Need to thank at pulpit'
    WHEN '10. Released' THEN '12. Released'
    WHEN '11. Declined' THEN '14. Declined'
    ELSE new_value END
WHERE field = 'Status';

-- Entries already fully recorded in LCR move to Complete now.
INSERT INTO calling_pipeline_history (calling_id, changed_at, changed_by, field, old_value, new_value)
SELECT id, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 'Recorded in LCR', 'Status', status,
  CASE WHEN type = 'Calling' THEN '8. Calling complete' ELSE '13. Release complete' END
FROM calling_pipeline
WHERE (type = 'Calling' AND status = '7. Set apart' AND sustain_recorded = 1 AND set_apart_recorded = 1)
   OR (type = 'Release' AND status = '12. Released' AND release_recorded = 1);

UPDATE calling_pipeline SET status = '8. Calling complete', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE type = 'Calling' AND status = '7. Set apart' AND sustain_recorded = 1 AND set_apart_recorded = 1;
UPDATE calling_pipeline SET status = '13. Release complete', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE type = 'Release' AND status = '12. Released' AND release_recorded = 1;
