# Security test, 2026-11-30 (agent self-test, not independent)

Run by Claude Code (agent) at the owner's request. **This is not the independent security test (M5).** It is a light, non-destructive check of staging and public production addresses. Independent reviewer: NONE. Nothing here certifies security or compliance.

## What was run, and the actual result

| Check                                                                         | Target                         | Result                                                                                                                                                                                     |
| ----------------------------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm audit --omit=dev --audit-level=high`                                     | repo                           | 0 vulnerabilities                                                                                                                                                                          |
| CI Security workflow (SAST, secrets scan, workflow security)                  | `main`                         | green at last check (see PROJECT_STATUS)                                                                                                                                                   |
| Response headers                                                              | staging `/` and production `/` | HSTS (2 years, subdomains), nosniff, `Referrer-Policy: no-referrer`, COOP, CORP same-origin, strict CSP with `frame-ancestors 'none'` and `default-src 'none'`, Permissions-Policy present |
| Protected routes without a session                                            | staging                        | `/api/v1/partners/me` 401, `/api/v1/groups` 401, `/api/auth/me` 401; `/admin` and `/admin/api/*` 404 on the app Worker                                                                     |
| Forged session cookie                                                         | staging                        | 401                                                                                                                                                                                        |
| Sensitive files                                                               | staging                        | `/.env`, `/.git/config`, `/wrangler.toml`, path traversal: all 404                                                                                                                         |
| HTTP methods on `/`                                                           | staging                        | POST, PUT, DELETE, TRACE all 405                                                                                                                                                           |
| CORS from a foreign origin                                                    | staging                        | no `Access-Control-Allow-Origin` header                                                                                                                                                    |
| WebSocket to a group room with no session                                     | staging                        | 404 (refused)                                                                                                                                                                              |
| Invalid sign-in token; 300 KB body                                            | staging                        | 403 both, no crash                                                                                                                                                                         |
| Admin Worker, no Access token; with a forged `Cf-Access-Jwt-Assertion` header | production                     | 302 to Cloudflare Access both; the forged token is not accepted                                                                                                                            |

## Findings

| #   | Finding                                                                                                                                                                                                                               | Severity (agent view) | Suggested action                                                                                                                                                  |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1  | 12 rapid invalid sign-in attempts all returned 403, none 429: no rate limit is visible on `/api/auth/google`. Google verifies the token, so guessing is not feasible, but floods cost Worker requests on the free plan (100,000/day). | Low                   | Add one Cloudflare rate-limiting rule (free plan allows one) on `/api/auth/*` and `/api/v1/*`. Owner action in the dashboard: Security, WAF, Rate limiting rules. |
| S2  | Group join codes: 8 characters per group, expiry and block list exist (ADR 0017). Brute-force resistance under load was not tested.                                                                                                   | Info                  | Include in the independent test.                                                                                                                                  |
| S3  | Live group location (WebSocket room) was not tested for cross-group access (member of group A reading group B). Worker tests in `tests/worker/group-live.test.ts` cover the design.                                                   | Medium until tested   | Two-account test on staging before production release (see live-location-release-plan).                                                                           |

Not tested by the agent: authenticated flows, Google sign-in abuse, push notification abuse, denial of service, anything on production beyond header and redirect checks, client-side (XSS) testing in a browser, dependency chain beyond `npm audit`.

## Doing the independent test yourself or with a helper

Option A (free, about 1 hour): run OWASP ZAP baseline against staging only. Install Docker, then in a terminal:

```
docker run --rm -t ghcr.io/zaproxy/zaproxy:stable zap-baseline.py -t https://pushkara-mitra-staging.dreamteamtech.workers.dev -I
```

Send me the printed summary (it ends with counts of FAIL and WARN). Do not run it against production, and do not use the active scan (`zap-full-scan.py`) without telling me first.

Option B: ask a person you trust who does security work, or a freelance tester, to test **staging only**, using the brief below. Ask them to report findings by email to you, and send me the report.

Option C: run the prompt below in a fresh Claude Code session in this repository (it reviews code, not live systems):

```
Act as an application security reviewer for this repository (Cloudflare Worker + Preact PWA, D1,
Durable Object, Google sign-in, Cloudflare Access admin Worker). Read docs/decisions/0004,
0008, 0017, 0019, 0020 and CLAUDE.md first. Review src/ and web/src/ for: authentication and
session handling (src/auth*, cookies, nonce), authorisation on every /api/v1 route (can user A
read or change user B's group, partner record or consent?), the group live room (can a member of
group A see group B? are positions ever written to storage or logs?), input validation and body
limits, SQL built from user input, XSS in the web app (innerHTML, dangerouslySetInnerHTML, URL
handling), CSP and Permissions-Policy correctness, SSRF in server fetches (weather), push
notification abuse (VAPID, endpoint validation), rate limiting, and secrets in the repo. Report
each finding with file and line, severity, a concrete exploit scenario and a fix. Do not change
code. Do not call live systems. Mark anything you could not verify as UNVERIFIED.
```

### Brief for an outside tester (copy into an email)

> Scope: https://pushkara-mitra-staging.dreamteamtech.workers.dev (staging only). Out of scope: pushkaramitra.app, admin.pushkaramitra.app, Cloudflare, Google, denial-of-service, social engineering, other users' real data. Please use your own test Google accounts. Goals: authentication and session flaws, access control between users and groups (including the live location room), injection and XSS, push notification abuse, information leaks, misconfiguration. Report: title, severity, steps to reproduce, impact, suggested fix. Send findings privately to the contact on the About page. Please do not publish before we agree a date.

## After the test

Send me the report. I will fix what is in code, add regression tests, record each finding and its closure here, and update the "Independent security test" row in [release-readiness](release-readiness.md). That row changes to complete only when someone other than the agent has tested and the findings are closed.
