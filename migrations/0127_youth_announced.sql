-- Youth quorum and class callings aren't sustained in sacrament meeting; they're announced
-- once for awareness after being sustained (or released) in the quorum or class. This is the
-- Sunday that happened. Existing finished entries are marked as already announced.
ALTER TABLE calling_pipeline ADD COLUMN youth_announced TEXT;
UPDATE calling_pipeline SET youth_announced = '2000-01-01'
  WHERE status IN ('5. Sustained', '6. Set apart', '9. Need to thank at pulpit', '10. Released');
