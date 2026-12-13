-- Ordinances tracker: whether the candidate has met with the bishop (checked by hand).
ALTER TABLE ordinances ADD COLUMN met_with_bishop INTEGER NOT NULL DEFAULT 0;
