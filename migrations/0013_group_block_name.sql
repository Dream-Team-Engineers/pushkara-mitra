-- My Group: the first name of a person the group owner removed, kept on the block row so the owner can
-- recognise them in a "Removed people" list and allow them back (owner request 2026-12-06). Taken from
-- the membership row at the moment of removal (first word of the Google name, at most 20 characters);
-- shown only to the group's owner. Deleted with the block row: when the owner allows the person back,
-- with the group at its end, and on the person's erasure. Expand-only: the previous Worker ignores it.
-- NEEDS REVIEW (OQ-024, data inventory DI-17).
-- Separate each statement with a blank line (the tests apply this file statement by statement).

ALTER TABLE group_block ADD COLUMN display_name TEXT CHECK (display_name IS NULL OR length(display_name) <= 20);
