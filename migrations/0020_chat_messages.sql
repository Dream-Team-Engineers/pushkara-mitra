-- Chat rooms, typed messages and moderation (ADR 0025 amendment, data inventory DI-31, consent CON-10).
-- NEEDS REVIEW (OQ-087, OQ-088). Staging only; apply BEFORE the code that uses it.
--
-- Messages are short text only: no images, audio, video, links, phone numbers or positions. They are
-- kept until a purge date (the owner sets it as the event end plus about a month; without one, 30
-- days after posting) and are then deleted. Members read only the last 24 hours of their own room.
-- The rest is kept only so staff can review a report.
-- A message is NOT tied to the room row (rooms vanish when empty); room_id is a plain reference.
-- Reports and lockouts: three different people reporting one person in a room removes that person from
-- the room and opens a case for staff (chat_case). The case locks that person out of rooms for 24
-- hours; staff then continue the ban or revoke it.
-- Separate each statement with a blank line (the tests apply this file statement by statement).

CREATE TABLE chat_message (
  id          TEXT NOT NULL PRIMARY KEY,
  room_id     TEXT NOT NULL,
  sender_ref  TEXT NOT NULL,
  sender_name TEXT NOT NULL CHECK (length(sender_name) BETWEEN 1 AND 20),
  body        TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 300),
  reply_to    TEXT,
  created_at  TEXT NOT NULL,
  purge_at    TEXT NOT NULL
) STRICT;

CREATE INDEX idx_chat_message_room ON chat_message (room_id, created_at);

CREATE INDEX idx_chat_message_sender ON chat_message (sender_ref, created_at);

CREATE INDEX idx_chat_message_purge ON chat_message (purge_at);

CREATE TABLE chat_report (
  id           TEXT NOT NULL PRIMARY KEY,
  room_id      TEXT NOT NULL,
  reporter_ref TEXT NOT NULL,
  target_ref   TEXT NOT NULL,
  reason       TEXT NOT NULL CHECK (reason IN ('abuse','vulgar','spam','other')),
  created_at   TEXT NOT NULL,
  purge_at     TEXT NOT NULL,
  UNIQUE (room_id, reporter_ref, target_ref)
) STRICT;

CREATE INDEX idx_chat_report_target ON chat_report (target_ref, created_at);

CREATE INDEX idx_chat_report_purge ON chat_report (purge_at);

CREATE TABLE chat_case (
  id           TEXT NOT NULL PRIMARY KEY,
  target_ref   TEXT NOT NULL,
  target_name  TEXT NOT NULL CHECK (length(target_name) BETWEEN 1 AND 20),
  room_id      TEXT NOT NULL,
  room_label   TEXT NOT NULL CHECK (length(room_label) BETWEEN 1 AND 120),
  reports      INTEGER NOT NULL CHECK (reports >= 1),
  reasons      TEXT NOT NULL CHECK (length(reasons) <= 80),
  status       TEXT NOT NULL CHECK (status IN ('locked','banned','revoked')),
  opened_at    TEXT NOT NULL,
  lock_until   TEXT NOT NULL,
  decided_at   TEXT,
  decided_by   TEXT CHECK (decided_by IS NULL OR length(decided_by) <= 64),
  purge_at     TEXT NOT NULL
) STRICT;

CREATE INDEX idx_chat_case_target ON chat_case (target_ref, status);

CREATE INDEX idx_chat_case_status ON chat_case (status, opened_at);
