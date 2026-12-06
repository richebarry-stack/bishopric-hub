-- Action items can carry free-form notes (progress, details), editable by anyone who can edit the item.
ALTER TABLE tasks ADD COLUMN notes TEXT;
