-- Explore Groups: a person who found a group by its name asks to join, and the group leader decides
-- (owner request 2026-12-09). One row per person per group, holding the pseudonym and the first name
-- (at most 20 characters) shown only to the leader. No mobile number or other contact detail is stored
-- or searched. Deleted on approval or decline, with the group at its end, and on the person's erasure.
-- Expand-only: the previous Worker never reads it. NEEDS REVIEW (data inventory).
-- Separate each statement with a blank line (the tests apply this file statement by statement).

CREATE TABLE group_request (
  group_id     TEXT NOT NULL REFERENCES group_(id) ON DELETE CASCADE,
  subject_ref  TEXT NOT NULL,
  requested_at TEXT NOT NULL,
  display_name TEXT CHECK (display_name IS NULL OR length(display_name) <= 20),
  PRIMARY KEY (group_id, subject_ref)
) STRICT;
