# 0015. SOS: multi-channel delivery — owner-stated direction

Status: **PROPOSED — owner direction recorded 2026-11-15; operational and legal review PENDING.** SOS is life-safety. Nothing here may be presented to users as guaranteed emergency service. No emergency number may be shown unless verified against an official source (OQ-register item for emergency numbers).

## Decision (proposed)

Channels, in escalation order:

1. **WebSocket** (Durable Object) for real-time group updates and for staff dashboards. Location lives in DO memory only (ADR 0004).
2. **HTTP API fallback** for SOS submission when the socket is unavailable. Idempotent (client-generated request ID), rate-limited, schema-validated, no login required.
3. **Local queue** in the PWA (IndexedDB) stores unsent SOS requests while offline and retries with backoff when connectivity returns. The user sees the true state: queued, sent, acknowledged. Never show "sent" before the server acknowledges.
4. **SMS** as alternative notification (to staff and, if approved, to a configured contact). Provider, DLT registration and cost unverified.
5. **Staff call** as manual escalation: the staff console shows an unacknowledged-SOS timer and the on-duty contact list; a human phones the pilgrim or responders.

## Conflict that needs an owner decision (OQ-035)

A useful SOS conveys where the person is. Hard Rule 1 and ADR 0004 forbid persisting or logging location. Proposed handling, not approved: the SOS payload carries location only to the staff view in memory and in the SMS text; the Postgres SOS record stores no coordinates (time, status, acknowledgement, free-text category only). Whether even an SMS body containing coordinates violates the rule's intent, and what retention applies to the SMS provider's own logs, needs a written owner and counsel decision and an ADR 0004 amendment before any implementation.

## Requirements

- Abuse controls (rate limit, no PII echo), audit log of staff acknowledgements without location.
- Accessibility: large button, Telugu and Hindi labels, works one-handed.
- Test on slow and offline networks before any claim of reliability.

## What is built (12 Dec 2026, gap review fix; FLAG_SOS and `sosDispatch` still off)

Built without any location, so it changes nothing that OQ-035 has to decide:

- **Responder delivery** (`src/sos/responder.ts`): each SOS is sent to one https webhook set per environment as Worker secrets: `SOS_RESPONDER_URL`, `SOS_RESPONDER_SECRET` (32+ characters) and `SOS_RESPONDER_FORMAT` (`json`, HMAC-signed, the default; or `text`, the chat incoming-webhook shape). Nobody is named in code. The alert carries the reference, category, time and whether it is a reminder: no location, IP address, device, name, phone number or free text.
- **Fail closed**: with FLAG_SOS on but no valid responder, `POST /api/v1/sos` answers 503 and stores nothing, so the page falls back to calling 112.
- **Honest reply**: `202 {status: "received", reference, staffNotified}`. `staffNotified` is true only when the receiver answered 2xx. The page (`web/src/features/help/SosAlert.tsx`) says "alerted, nobody has confirmed yet" or "not reached, call 112", never that help is coming.
- **Escalation**: the 15-minute cron re-sends, as reminders, reports nobody has acknowledged, from 10 minutes to 2 hours old, at most 20 per run (`src/sos/escalation.ts`).
- **Staff console**: the admin dashboard's SOS tab lists reports from the last 24 hours, waiting ones longest first, refreshing every 30 seconds. With FLAG_SOS on the admin Worker, staff acknowledge a report; that stops its reminders and writes `sos_audit` (migration 0018: report, Access subject, time).
- **Client retry**: the page retries a lost attempt twice with the same request id (1 s, then 3 s). The offline IndexedDB queue (channel 3) and SMS (channel 4) are not built.

Before switching on (Lead and owner): choose who receives the alerts and set the three secrets; decide OQ-035 (location) and the retention of `sos_request` and `sos_audit`; apply migration 0018; native review of the new Telugu and Hindi strings (OQ-078); test on slow and offline networks; change the N12 scope guard (`tests/guards/v1-scope.test.ts`) with the owner's approval. Steps: `docs/operations/sos-delivery.md`.
