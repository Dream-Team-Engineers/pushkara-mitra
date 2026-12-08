-- Group messages (ADR 0023). Forward-only. Applied by `wrangler d1 migrations apply`.
-- Expand-only: adds a table and a trigger; the previous Worker ignores both. NEEDS REVIEW (OQ-071,
-- data inventory DI-28).
--
-- A member sends one of five ready-made messages to their group. No typed text and no coordinates:
-- at most the id of a ghat the sender picked from the published list. Gone after 24 hours, and at
-- once when the sender leaves, is removed or erases their account, or the group ends (the trigger).
-- Apply BEFORE switching FLAG_GROUP_MESSAGES on.
-- Separate each statement with a blank line (the tests apply this file statement by statement).

CREATE TABLE group_notice (
  id         TEXT NOT NULL PRIMARY KEY,
  group_id   TEXT NOT NULL REFERENCES group_(id) ON DELETE CASCADE,
  sender_ref TEXT NOT NULL,
  kind       TEXT NOT NULL CHECK (kind IN ('safe','where','wait','meet','lost')),
  ghat_id    TEXT CHECK (ghat_id IS NULL OR length(ghat_id) <= 64),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
) STRICT;

CREATE INDEX idx_group_notice_group ON group_notice (group_id, created_at);

CREATE INDEX idx_group_notice_sender ON group_notice (sender_ref, created_at);

CREATE TRIGGER group_notice_leaves_with_member AFTER DELETE ON membership BEGIN DELETE FROM group_notice WHERE group_id = OLD.group_id AND sender_ref = OLD.subject_ref; END;
