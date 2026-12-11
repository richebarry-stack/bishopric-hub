-- When each bishopric agenda item was first added. "Copy from last week" carries
-- the original time forward, so an item copied week to week keeps its first date.
-- New rows get it from the API (ALTER TABLE can't default to the current time).
ALTER TABLE bishopric_agenda_items ADD COLUMN created_at TEXT;

-- Backfill: an item whose text (ignoring case and outer spaces) was on the agenda of
-- the meeting before it is treated as a copy of that one. Each chain of copies gets
-- the earliest updated_at in the chain, the best record available.
WITH RECURSIVE
  dates(d) AS (SELECT DISTINCT meeting_date FROM bishopric_agenda_items),
  prev(d, pd) AS (SELECT d, (SELECT MAX(d2.d) FROM dates d2 WHERE d2.d < dates.d) FROM dates),
  items AS (SELECT id, meeting_date, lower(trim(item)) AS k, updated_at FROM bishopric_agenda_items WHERE trim(item) <> ''),
  link(id, parent) AS (
    SELECT i.id, (SELECT MIN(p.id) FROM items p JOIN prev ON prev.d = i.meeting_date
                  WHERE p.meeting_date = prev.pd AND p.k = i.k)
    FROM items i
  ),
  chain(id, root) AS (
    SELECT id, id FROM link WHERE parent IS NULL
    UNION ALL
    SELECT l.id, c.root FROM link l JOIN chain c ON l.parent = c.id
  ),
  first(root, t) AS (
    SELECT c.root, MIN(i.updated_at) FROM chain c JOIN items i ON i.id = c.id GROUP BY c.root
  )
UPDATE bishopric_agenda_items
SET created_at = (SELECT f.t FROM chain c JOIN first f ON f.root = c.root WHERE c.id = bishopric_agenda_items.id)
WHERE created_at IS NULL;

UPDATE bishopric_agenda_items SET created_at = updated_at WHERE created_at IS NULL;
