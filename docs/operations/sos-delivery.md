# SOS delivery: how to switch it on (staging first)

Status: built 12 Dec 2026, **off everywhere**. SOS is life-safety: nothing here may be presented to
pilgrims as an emergency service, and 112 stays the first button. Design and open decisions: ADR 0015,
OQ-035.

## What it does

1. A pilgrim taps one kind of help (medical, lost person, crowd danger, other) under the call buttons
   on Emergency & SOS.
2. `POST /api/v1/sos` keeps the report (category and time only) and sends it to the responder webhook.
   The page says whether the responder's system accepted it. No location is sent.
3. Every 15 minutes, reports nobody has acknowledged (10 minutes to 2 hours old) are sent again,
   marked as reminders.
4. Staff open the admin dashboard, SOS tab, and press Acknowledge. Reminders stop; `sos_audit` records
   who acknowledged it and when.

## Decisions needed first

| Decision                                                                    | Who             | Where it goes                |
| --------------------------------------------------------------------------- | --------------- | ---------------------------- |
| Who receives SOS alerts (a staff chat, an SMS gateway, a control-room tool) | Lead            | `SOS_RESPONDER_URL` secret   |
| Whether a location may travel with an SOS                                   | Owner, counsel  | OQ-035, ADR 0004 amendment   |
| How long SOS reports and acknowledgements are kept                          | Owner           | OQ-035, data inventory DI-29 |
| Telugu and Hindi wording of the new strings                                 | Native reviewer | OQ-078                       |

## Steps for staging (each needs the owner's go-ahead)

1. Apply migration `0018_sos_audit.sql` to the staging database (the staging deploy does this once its
   Cloudflare token has D1 edit access).
2. Set the secrets on the staging app Worker (from a laptop with Cloudflare access):
   - `npx wrangler secret put SOS_RESPONDER_URL --env staging` (an https address)
   - `npx wrangler secret put SOS_RESPONDER_FORMAT --env staging` (`text` for a chat incoming
     webhook, `json` for a tool that checks the signature)
   - `npx wrangler secret put SOS_RESPONDER_SECRET --env staging` (32+ characters; required for
     `json`)
3. Set `FLAG_SOS = "enabled"` in `[env.staging.vars]` of `wrangler.toml` (app Worker) and in the
   staging vars of `wrangler.admin.toml` (admin Worker, for the Acknowledge button).
4. The page button needs `sosDispatch` in `web/src/shared/flags/flags.ts`, which the N12 guard keeps
   the literal `false`; changing it is a deliberate change to `tests/guards/v1-scope.test.ts` with the
   owner's approval.
5. Test: send one of each kind from a phone, see each arrive at the receiver, see the reminder after
   10 to 25 minutes, acknowledge it on the dashboard and see the reminders stop. Repeat on a slow and an
   offline network.

## Checking the json signature (receiver side)

Headers `X-Pushkara-Timestamp` (Unix seconds) and `X-Pushkara-Signature` (`sha256=` and the hex
HMAC-SHA256 of `timestamp + "." + raw body`, keyed with `SOS_RESPONDER_SECRET`). Reject a timestamp
more than five minutes old. The body is
`{"kind":"sos","version":1,"reference":"…","category":"medical|lost|crowd|other","createdAt":"…","reminder":false}`.
