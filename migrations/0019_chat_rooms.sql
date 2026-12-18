-- Chat rooms: room directory and the one-room rule (ADR 0025, data inventory DI-30, consent CON-10).
-- NEEDS REVIEW (OQ-087, OQ-024). Staging only; apply BEFORE switching FLAG_CHAT_ROOMS on.
--
-- A room is named only by fixed keys, never by typed text: a theme (travel, carpool, stay), an anchor
-- (the event itself, a published ghat, or a place the pilgrim travels from) and a running number.
-- Each room has a share code that only its members are shown, so a person can bring friends and
-- family into the same room. A person is in at most one room (the primary key on subject_ref), and a room holds at most 25.
-- Membership ends by itself (expires_at) and when the person leaves or erases their account; an empty
-- room is deleted. No message text, no position and no contact detail is stored here. This version
-- holds the directory only; typed lines come later.
--
-- consent_ledger is rebuilt only so its purpose list gains 'rooms' (SQLite cannot change a CHECK in
-- place). Rows and the append-only trigger are kept.
-- Separate each statement with a blank line (the tests apply this file statement by statement).

CREATE TABLE consent_ledger_new (
  id             TEXT NOT NULL PRIMARY KEY,
  subject_ref    TEXT NOT NULL,
  purpose_id     TEXT NOT NULL CHECK (purpose_id IN ('sign-in','group','pass','notifications','partner','partner_push','rooms')),
  notice_version TEXT NOT NULL CHECK (length(notice_version) BETWEEN 1 AND 40),
  locale         TEXT NOT NULL CHECK (locale IN ('te','en','hi')),
  decision       TEXT NOT NULL CHECK (decision IN ('granted','withdrawn')),
  at             TEXT NOT NULL
) STRICT;

INSERT INTO consent_ledger_new (id, subject_ref, purpose_id, notice_version, locale, decision, at)
  SELECT id, subject_ref, purpose_id, notice_version, locale, decision, at FROM consent_ledger ORDER BY rowid;

DROP TABLE consent_ledger;

ALTER TABLE consent_ledger_new RENAME TO consent_ledger;

CREATE INDEX idx_consent_subject ON consent_ledger (subject_ref, at);

CREATE TRIGGER consent_ledger_no_update BEFORE UPDATE ON consent_ledger BEGIN SELECT RAISE(ABORT, 'consent_ledger is append-only'); END;

CREATE TABLE chat_room (
  id          TEXT NOT NULL PRIMARY KEY,
  theme       TEXT NOT NULL CHECK (theme IN ('travel','carpool','stay')),
  anchor_kind TEXT NOT NULL CHECK (anchor_kind IN ('event','ghat','place')),
  anchor_id   TEXT NOT NULL CHECK (length(anchor_id) BETWEEN 1 AND 64),
  seq         INTEGER NOT NULL CHECK (seq >= 1),
  code        TEXT NOT NULL UNIQUE CHECK (length(code) = 8),
  created_at  TEXT NOT NULL,
  UNIQUE (theme, anchor_kind, anchor_id, seq)
) STRICT;

CREATE TABLE chat_room_member (
  subject_ref  TEXT NOT NULL PRIMARY KEY,
  room_id      TEXT NOT NULL REFERENCES chat_room(id) ON DELETE CASCADE,
  display_name TEXT CHECK (display_name IS NULL OR length(display_name) <= 20),
  joined_at    TEXT NOT NULL,
  expires_at   TEXT NOT NULL
) STRICT;

CREATE INDEX idx_chat_room_member_room ON chat_room_member (room_id);

CREATE TRIGGER chat_room_empties AFTER DELETE ON chat_room_member BEGIN DELETE FROM chat_room WHERE id = OLD.room_id AND NOT EXISTS (SELECT 1 FROM chat_room_member WHERE room_id = OLD.room_id); END;
