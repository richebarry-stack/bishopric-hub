-- An interview linked to a ward member shows that member's temple recommend (from the LCR
-- sync) instead of keeping its own copy, so the date is stored in one place only.
UPDATE interview_pipeline SET date_recommend_expires = NULL WHERE ward_member_id IS NOT NULL;
