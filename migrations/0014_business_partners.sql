-- Partner track, separate from volunteers (owner decision 2026-12-07). Forward-only, expand-only:
-- no existing table changes. A person may be a volunteer (table `partner`) and a business partner
-- (these tables) at the same time; the two are approved separately by staff.
-- DI-27 (NEEDS REVIEW, OQ-024, OQ-045). Name and email come only from the person's own Google
-- sign-in, are shown to admins only and are deleted with the other partner data (retention, erasure).
-- Listings hold fixed choices only: category, service, ghat and dates. No free text, phone, photo,
-- link or location anywhere here.
-- Separate each statement with a blank line (the tests apply this file statement by statement).

CREATE TABLE business_profile (
  subject_ref TEXT NOT NULL PRIMARY KEY,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','suspended')),
  name        TEXT CHECK (name IS NULL OR length(name) <= 60),
  email       TEXT CHECK (email IS NULL OR length(email) <= 254),
  applied_at  TEXT NOT NULL,
  decided_at  TEXT,
  decided_by  TEXT
) STRICT;

CREATE INDEX idx_business_profile_status ON business_profile (status, applied_at);

-- One row per place or service: a person may have several (many ghats, shops, franchises, date ranges).
CREATE TABLE business_listing (
  id          TEXT NOT NULL PRIMARY KEY,
  subject_ref TEXT NOT NULL,
  category    TEXT NOT NULL CHECK (category IN ('pandit','shop','small_business','misc')),
  service     TEXT NOT NULL CHECK (length(service) BETWEEN 1 AND 32),
  ghat_id     TEXT NOT NULL CHECK (length(ghat_id) BETWEEN 1 AND 64),
  from_date   TEXT NOT NULL CHECK (length(from_date) = 10),
  to_date     TEXT NOT NULL CHECK (length(to_date) = 10),
  created_at  TEXT NOT NULL
) STRICT;

CREATE INDEX idx_business_listing_subject ON business_listing (subject_ref);

CREATE INDEX idx_business_listing_ghat ON business_listing (ghat_id, to_date);
