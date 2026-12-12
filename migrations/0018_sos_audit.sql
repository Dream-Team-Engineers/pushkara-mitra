-- Staff acknowledgements of SOS reports (ADR 0015: "audit log of staff acknowledgements without
-- location"; gap review 11 Dec 2026). One row each time a staff member acknowledges a report on the
-- dashboard's SOS tab: which report, the Cloudflare Access subject of the staff member, when. No
-- pilgrim data, no location, no free text. Written only when FLAG_SOS is enabled on the admin Worker.
-- Expand-only: the previous Workers never read it. NEEDS REVIEW (data inventory, retention OQ-035).
-- Separate each statement with a blank line (the tests apply this file statement by statement).

CREATE TABLE sos_audit (
  id      TEXT NOT NULL PRIMARY KEY,
  sos_id  TEXT NOT NULL,
  admin   TEXT NOT NULL,
  action  TEXT NOT NULL CHECK (action IN ('acknowledged')),
  at      TEXT NOT NULL
) STRICT;

CREATE INDEX idx_sos_audit_sos ON sos_audit (sos_id);
