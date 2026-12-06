-- Gluten Free page: who in the ward is gluten free. Kept on the member so roster syncs leave it alone.
ALTER TABLE ward_members ADD COLUMN gluten_free INTEGER NOT NULL DEFAULT 0;
