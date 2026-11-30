# Live group location and metrics: release plan (prepared 2026-11-30)

Prepared by Claude Code (agent) at the owner's request ("enable live group location and all", 2026-11-30). **Staging first. Production is not changed by this file.** Independent reviewer: NONE. Legal sign-off: none.

## What "on" means (ADR 0017, ADR 0004)

- Members who tick consent and switch sharing on appear as named pins on the Group and Map screens, to members of the same group only. Position is rounded to about 1 m, held in the group's Durable Object memory only, never written to D1, storage, KV, R2 or logs (guard `tests/guards/no-location-persistence.test.ts`), dropped when the screen closes, hidden after 2 minutes without refresh.
- "Device location" (`DEVICE_LOCATION`) lets the Map show the person's own blue dot, foreground only, after a tap, never sent unless they share with their group.
- "Metrics" (`FLAG_METRICS`) counts app opens and installs by event and language, no identifier (ADR 0018).

## State today

| Layer              | Staging                                                                                               | Production                            |
| ------------------ | ----------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Worker vars        | `FLAG_GROUPS`, `FLAG_GROUP_LOCATION`, `FLAG_METRICS`, `DEVICE_LOCATION` all `enabled` (wrangler.toml) | `FLAG_GROUPS` only                    |
| Web build          | `--mode staging` compiles device location, groups, metrics                                            | `--mode release` compiles groups only |
| Permissions-Policy | `geolocation=(self)` (checked live on staging)                                                        | geolocation denied                    |

So staging already runs the full feature set. The remaining staging work is a **test**, not a build. Checks the agent ran today: location guards and wrangler-config guard, 156 tests passed; full `npm run check` 1,224 passed.

## Staging test the owner runs (about 20 minutes, two phones or two Chrome profiles)

URL: https://pushkara-mitra-staging.dreamteamtech.workers.dev

1. Phone A: sign in with Google account 1, create a group named "Test A", accept the group consent, switch sharing on, allow the browser location prompt.
2. Phone B: sign in with account 2, join with the code. Both see each other as named pins on Map and Group screens.
3. Walk 20 m: the pin moves within a few seconds.
4. Phone A: switch sharing off. Phone B: A's pin disappears.
5. Close the screen on A. Wait 2 minutes. B shows A with no position.
6. Create a second group "Test B" with a third profile or account. Confirm Test A members never see Test B's pins and vice versa.
7. Owner (A) removes B. B is disconnected and cannot rejoin with the same code.
8. Deny the browser location permission on one phone: the app shows a clear message and nothing breaks.
9. Turn on airplane mode mid-session: the screen shows reconnecting, no crash. Turn it back on: it recovers.
10. Install the app, open it twice: the admin dashboard Growth tab counts opens (no identifiers shown).
11. Write the result of each step (pass or what you saw) and tell me.

## What must be decided before production (blocking)

| #   | Item                                                                                                                                                                                                            | Why                                                                                | Who                                                                                                |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| P1  | Counsel answer on live location among people who may include minors (OQ-035, OQ-030, ADR 0006)                                                                                                                  | Location of children is the highest-risk data in the app                           | Counsel / owner decision recorded in OQ-024                                                        |
| P2  | Consent wording `group-1` covers live location and "Group or Map screen"; decide if it becomes `group-2` (OQ-047)                                                                                               | Consent must match what happens                                                    | Counsel; then te/hi native review                                                                  |
| P3  | Privacy notice includes location, retention (none stored) and processors                                                                                                                                        | DPDP notice before collection                                                      | Counsel                                                                                            |
| P4  | Free-plan capacity: each open group screen holds a WebSocket to a Durable Object; Free plan limits are 100,000 requests/day and a duration allowance; WebSocket traffic could exhaust it faster than page loads | The whole app returns errors when the Worker limit is hit (OQ-028, owner accepted) | Owner accepted free plan; recommend a load test or a 1-week soft launch of location to watch usage |
| P5  | UptimeRobot and Cloudflare usage alerts in place                                                                                                                                                                | You will see failures                                                              | Owner                                                                                              |

If the owner decides to go ahead before counsel, P1 to P3 are recorded as an owner decision in OQ-024, and the notice must say what is true. The agent will not describe this as compliant.

## Production change list (not applied; applied only on the owner's explicit go)

1. `vite.config.ts`: `VITE_DEVICE_LOCATION` and `VITE_METRICS` become `staging || release` (device location, metrics compiled in).
2. `wrangler.toml` `[env.production.vars]`: add `DEVICE_LOCATION = "enabled"`, `FLAG_GROUP_LOCATION = "enabled"`, `FLAG_METRICS = "enabled"`.
3. Update the guard `tests/guards/google-signin-config.test.ts` (it currently asserts these stay off in production) and the comments in `wrangler.toml` and `vite.config.ts`.
4. Update PROJECT_STATUS, ADR 0017 note, data inventory DI-11 and DI-16, OQ-047.
5. `npm run ship:production` (gate runs first), then verify: `/healthz`, response header `Permissions-Policy: geolocation=(self)`, a two-account test on production, admin Growth tab.

## Rollback

- Switch location off without a deploy: this needs `FLAG_GROUP_LOCATION` to be a secret or var changed in the dashboard; as a `wrangler.toml` var it needs a redeploy. Recommended: set `FLAG_GROUP_LOCATION` and `FLAG_METRICS` as **secrets** on production (`wrangler secret put`), as was done for weather and push, so the kill switch is one delete with no deploy. Whether `DEVICE_LOCATION` can move to a secret depends on `src/index.ts:178` reading `env.DEVICE_LOCATION`, which works for secrets too.
- Full rollback: `npx wrangler rollback --env production`.
- No data to clean up: no location is stored.
