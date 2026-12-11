-- River gauge readings copied by staff from the official CWC daily flood bulletin into the CMS Google
-- Sheet tab `river_gauge`, pulled by the 15-minute cron (gap review 11 Dec 2026, OQ-053). One row per
-- station, replaced on every sync. Public river data only: no person, account, device or location of a
-- user. Read by GET /api/public/river only when FLAG_RIVER is enabled and RIVER_FEED_URL is unset.
-- Expand-only: the previous Worker never reads it. NEEDS REVIEW (data inventory, source terms OQ-053).
-- Separate each statement with a blank line (the tests apply this file statement by statement).

CREATE TABLE cms_river_gauge (
  station     TEXT NOT NULL PRIMARY KEY CHECK (station IN ('rajahmundry', 'dowleswaram')),
  level_m     REAL NOT NULL,
  warning_m   REAL NOT NULL,
  danger_m    REAL NOT NULL,
  trend       TEXT CHECK (trend IS NULL OR trend IN ('rising', 'steady', 'falling')),
  observed_at TEXT NOT NULL,
  source      TEXT NOT NULL,
  updated_at  TEXT NOT NULL
) STRICT;
