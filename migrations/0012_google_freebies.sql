-- Google freebies layer: Sheets CMS cache, build-time translations + quota, public Web Push subscriptions,
-- optional YouTube metadata (30-day refresh/purge), and fetch_log / sync state.
-- No user GPS, coordinates, names, or personal data are stored here (Non-negotiable rule 2).
-- Separate each statement with a blank line (tests split on `;\s*\n\s*\n`).

CREATE TABLE cms_notice (
  id          TEXT NOT NULL PRIMARY KEY,
  title_en    TEXT NOT NULL,
  title_te    TEXT,
  title_hi    TEXT,
  body_en     TEXT NOT NULL,
  body_te     TEXT,
  body_hi     TEXT,
  severity    TEXT NOT NULL CHECK (severity IN ('info','advisory','severe','extreme')),
  topic       TEXT NOT NULL DEFAULT 'all',
  source      TEXT NOT NULL,
  verified_on TEXT NOT NULL,
  active      INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  updated_at  TEXT NOT NULL
) STRICT;

CREATE INDEX idx_cms_notice_active ON cms_notice (active, verified_on);

CREATE TABLE cms_timetable (
  id          TEXT NOT NULL PRIMARY KEY,
  mode        TEXT NOT NULL CHECK (mode IN ('train','bus','flight')),
  service_no  TEXT NOT NULL,
  name_en     TEXT NOT NULL,
  name_te     TEXT,
  name_hi     TEXT,
  origin      TEXT NOT NULL,
  destination TEXT NOT NULL,
  departs     TEXT NOT NULL,
  arrives     TEXT NOT NULL,
  frequency   TEXT,
  verified_on TEXT NOT NULL,
  source      TEXT NOT NULL,
  updated_at  TEXT NOT NULL
) STRICT;

CREATE INDEX idx_cms_timetable_mode ON cms_timetable (mode, departs);

CREATE TABLE cms_darshan_timing (
  id             TEXT NOT NULL PRIMARY KEY,
  temple_or_ghat TEXT NOT NULL,
  slot_name_en   TEXT NOT NULL,
  slot_name_te   TEXT,
  slot_name_hi   TEXT,
  start_time     TEXT NOT NULL,
  end_time       TEXT NOT NULL,
  days           TEXT NOT NULL DEFAULT 'daily',
  notes_en       TEXT,
  notes_te       TEXT,
  notes_hi       TEXT,
  verified_on    TEXT NOT NULL,
  source         TEXT NOT NULL,
  updated_at     TEXT NOT NULL
) STRICT;

CREATE TABLE translations_override (
  key         TEXT NOT NULL,
  lang        TEXT NOT NULL CHECK (lang IN ('te','hi')),
  text        TEXT NOT NULL,
  reviewer    TEXT NOT NULL,
  verified_on TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  PRIMARY KEY (key, lang)
) STRICT;

CREATE TABLE i18n_translation (
  key             TEXT NOT NULL,
  lang            TEXT NOT NULL CHECK (lang IN ('te','hi')),
  source_en       TEXT NOT NULL,
  translated_text TEXT NOT NULL,
  is_machine      INTEGER NOT NULL DEFAULT 1 CHECK (is_machine IN (0, 1)),
  review_status   TEXT NOT NULL DEFAULT 'pending' CHECK (review_status IN ('pending','approved')),
  reviewer        TEXT,
  updated_at      TEXT NOT NULL,
  PRIMARY KEY (key, lang)
) STRICT;

CREATE TABLE translation_quota (
  month      TEXT NOT NULL PRIMARY KEY,
  chars_used INTEGER NOT NULL DEFAULT 0 CHECK (chars_used >= 0),
  updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE cms_sync_state (
  feed            TEXT NOT NULL PRIMARY KEY,
  body_hash       TEXT NOT NULL,
  last_checked_at TEXT NOT NULL,
  last_changed_at TEXT
) STRICT;

CREATE TABLE fetch_log (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  source       TEXT NOT NULL,
  status       TEXT NOT NULL CHECK (status IN ('ok','unchanged','partial','error','quota_blocked')),
  rows_ok      INTEGER NOT NULL DEFAULT 0,
  rows_skipped INTEGER NOT NULL DEFAULT 0,
  detail       TEXT,
  created_at   TEXT NOT NULL
) STRICT;

CREATE INDEX idx_fetch_log_source ON fetch_log (source, created_at);

CREATE TABLE push_sub (
  endpoint   TEXT NOT NULL PRIMARY KEY CHECK (endpoint LIKE 'https://%' AND length(endpoint) <= 600),
  p256dh     TEXT NOT NULL,
  auth       TEXT NOT NULL,
  lang       TEXT NOT NULL CHECK (lang IN ('te','en','hi')),
  topics     TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_ok_at TEXT,
  fail_count INTEGER NOT NULL DEFAULT 0
) STRICT;

CREATE TABLE push_topic_rate (
  topic        TEXT NOT NULL PRIMARY KEY,
  last_sent_at TEXT NOT NULL
) STRICT;

CREATE TABLE alert_seen (
  alert_id   TEXT NOT NULL PRIMARY KEY,
  severity   TEXT NOT NULL,
  pushed_at  TEXT NOT NULL
) STRICT;

CREATE TABLE youtube_video (
  id            TEXT NOT NULL PRIMARY KEY,
  title         TEXT NOT NULL,
  published_at  TEXT NOT NULL,
  channel_title TEXT NOT NULL,
  fetched_at    TEXT NOT NULL
) STRICT;
