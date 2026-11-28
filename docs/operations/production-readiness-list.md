# Production readiness list (updated 2026-11-28)

Production has been live since 2026-11-28 with the owner's approval, as a release with only the features listed below switched on. Engineering readiness and legal sign-off are reported separately; this file certifies no legal compliance. Counsel review (OQ-024) and the other legal gates in [release-readiness](release-readiness.md) are still open.

## State today (2026-11-28, end of day)

- **Live:** app Worker `pushkara-mitra-production` at pushkaramitra.app and admin Worker `pushkara-mitra-admin-production` at admin.pushkaramitra.app (behind its own Cloudflare Access application, owner logged in). Source commits and Worker versions for each release are in the PROJECT_STATUS entries "Production release 1 to 6". Releases are made from the owner's machine with `npm run ship:production`, which builds the `release` mode of the web app; `deploy-production.yml` stays fail-closed.
- **Database:** production D1 `pushkara-mitra-production` has migrations 0001 to 0011 applied (0007 to 0011 on 2026-11-28).
- **On in production:** Google sign-in (client ID in `[env.production.vars]`), partners (`FLAG_PARTNERS`, both Workers), partner phone notifications (VAPID pair generated for production), groups without live position (`FLAG_GROUPS`), the live weather strip from MET Norway (`FLAG_WEATHER`, OQ-049).
- **Off in production:** live group location (`FLAG_GROUP_LOCATION`), app-open metrics (`FLAG_METRICS`), device location on the map (`DEVICE_LOCATION`, OQ-041), sample content and the sponsored strip (OQ-044).
- **Secrets set on production (values never shown):** app `SESSION_SECRET`, `VAPID_PUBLIC_KEY`, `FLAG_PARTNER_PUSH`, `FLAG_WEATHER`, `WEATHER_USER_AGENT`; admin `VAPID_PRIVATE_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_SUBJECT`, `FLAG_PARTNER_PUSH`.
- **Durable Object:** production uses an unused SQLite namespace because Workers Free refuses the other kind (ADR 0004 Amendment 3, owner approved 2026-11-28).

## Steps below: what is done

Done: 1 (OQ-026 accepted 2026-11-27), 2, 3 (migrations 0007 to 0011), 4 (client ID; device location stays off), 5 (partners and groups on; group location and metrics off), 6 (cron `30 3 * * *`), 7 (admin Worker and Access application), 10 (gate and `ship:production`, six times). Partly: 11 (the owner confirmed sign-in, partner approval and phone notifications on a phone; a group with two accounts on production and the new group names still need an owner check). Not done: 8 (counsel, launch day) and 9 (native review of te and hi strings added since 2026-11-26, now also the push, group-name and weather strings).

## Steps, in order (each needs the owner's go)

| #   | Step                                                                                                                                                                              | Owner approval needed                      | Verification                                                    |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | --------------------------------------------------------------- |
| 1   | Decide D1 region and residency position (OQ-026) before creating the production database                                                                                          | Yes                                        | OQ-026 answered                                                 |
| 2   | Production D1 already exists (see above); add its `[[env.production.d1_databases]]` binding                                                                                       | Yes                                        | `wrangler d1 list`                                              |
| 3   | Apply the missing migrations 0007 to 0010 to production D1 (0001 to 0006 were applied 2026-11-24; 0010 is the partner push table)                                                 | Yes                                        | `wrangler d1 migrations list --env production --remote`         |
| 4   | Production vars: `GOOGLE_CLIENT_ID` (owner's production OAuth client with production origin), `DEVICE_LOCATION` only if OQ-041 is settled                                         | Yes                                        | Sign-in on the production URL                                   |
| 5   | Flags: `FLAG_GROUPS`, `FLAG_GROUP_LOCATION`, `FLAG_METRICS` decided one by one; `FLAG_PARTNERS` stays **off** until OQ-045 and OQ-046 are answered                                | Yes, per flag                              | Route answers 503 when off, 200 when on; kill switch drill (M8) |
| 6   | Cron trigger `30 3 * * *` for the ended-group sweep (add `[env.production.triggers]`), needed before groups go live so first names are not kept                                   | Yes                                        | Dashboard cron log after the first run; no ended groups remain  |
| 7   | Admin Worker: add `[env.production]` to `wrangler.admin.toml`, its own Cloudflare Access application and AUD tag, policy naming the three admins; `FLAG_PARTNERS` matches the app | Yes                                        | 503 without Access token, 200 with an admin's                   |
| 8   | Privacy notice, consent and Contact us wording approved (OQ-029, OQ-047) and shown in the app                                                                                     | Counsel (launch day, OQ-024) and the owner | Legal status stays NEEDS REVIEW until signed off                |
| 9   | Native review of te and hi strings added since 2026-11-26 (list in PROJECT_STATUS)                                                                                                | Owner                                      | Recorded in O1                                                  |
| 10  | Full gate from the exact release commit: `npm ci`, `npm run gate`; then `npm run ship:production`                                                                                 | Yes, explicit                              | Deployed URL and `/healthz` 200, recorded with commit and time  |
| 11  | Post-deploy: sign-in, group with two accounts, Map pins, Partners (if on), `/healthz`, security headers                                                                           | Owner on phone                             | Written into PROJECT_STATUS with evidence                       |

## Rollback route

- App Worker: `npx wrangler rollback <version> --env production`, or `git revert <commit>` then redeploy.
- Migrations 0007 to 0011 only add tables, a nullable column or an index (0007 and 0010 also rebuild `consent_ledger`, keeping its rows); the previous app ignores them, so no down-migration is planned. Do not drop tables with data without the owner.
- Any flag off returns the feature to 503 without a deploy.

## Not in scope here

Independent security test (M5), accessibility audit, performance drills on a low-end device, and all legal gates remain NOT STARTED in [release-readiness](release-readiness.md). Also not started: uptime probe and alerts, a rollback rehearsal on staging, content verification (ghat coordinates, official dates), and the kill-switch and deletion drills.
