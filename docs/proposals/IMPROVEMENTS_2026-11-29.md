# Progress review and improvements, 2026-11-29

By Claude Code (agent) at commit `4c59885`. Proposals only: no code changed. Engineering readiness
and legal sign-off are separate; legal sign-off is **0 of 5** gates and nothing here certifies
compliance.

## Progress

| Part             | State (from `PROJECT_STATUS.md`, 2026-11-28)             |
| ---------------- | -------------------------------------------------------- |
| v1 product build | 12 of 12                                                 |
| Launch readiness | 6 of 16, 1 partly open                                   |
| Production       | Live since 2026-11-28 at pushkaramitra.app               |
| Event            | 26 June to 7 July 2027 (OQ-004), about seven months away |

Gate run on 2026-11-29 (`npm run gate`): 81 test files passed, 1 skipped; 1204 tests passed,
24 skipped; format clean; build done; all bundle budgets within (initial JS 35.2 of 100 KB, CSS 23.2
of 25 KB, map chunk 291.4 of 350 KB gzip); 175 routing cases passed.

**Update, same day:** findings 2 and 3 (the `/assets/` part) are built in the working tree, not yet
deployed. **2026-11-30:** also built: the map archive `ETag`, `If-Modified-Since`, reuse of the news and
weather answers in Worker memory, the SACHET route (off, no screen) and the records cleanup.

## Findings, most important first

### 1. Capacity: the free plan would be exhausted early in the event

- `run_worker_first = true` makes every static file a billed Worker request. Past the limit Cloudflare
  answers `429` ([static assets billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)).
- Workers Free allows 100,000 requests a day (search summary of Cloudflare's limits page).
- The built service worker precaches **45 files** at install. Estimate: at least about 47 requests
  per new visitor, so roughly **2,000 new visitors a day** before the site stops answering. This is
  arithmetic, not a load test. An app update downloads the precache again.

Do: (a) move to the paid plan before any publicity (OQ-028, owner); and (b) let static files bypass
the Worker (selective `run_worker_first`, security headers in a generated `_headers` file, because
[`_headers` does not apply to Worker responses](https://developers.cloudflare.com/workers/static-assets/headers/)).
(b) touches the security header design: it needs an ADR 0011 F3 amendment and guard tests per
environment, since the CSP differs by environment.

### 2. Offline: helplines and ghats disappear without signal

- Helplines and ghats come from `/api/public/content/*` with `cache: 'no-store'`, are held in memory
  only, and the service worker never caches `/api`. Opening the app with no signal therefore shows
  an error in place of the list (read from the code; not tried on a phone).
- The 112 button is built into the app and still works.
- Crowded ghats are where signal fails, and ADR 0003 chose offline-first.

Do: let the service worker keep the last good copy of the public, non-personal endpoints
(helplines, ghats, help points; later weather and news) and show its age. Needs a reviewed change to
the worker's "no `/api`" rule, with a guard listing the exact paths.

### 3. Caching headers

Observed on production: hashed files under `/assets/` are sent with
`Cache-Control: public, max-age=0, must-revalidate`. Their names change with their contents, so
`max-age=31536000, immutable` is safe and saves revalidation requests. The 4.36 MB map archive has a
one-day cache and no `ETag`, so a phone that did not tap "Save map" may fetch it again each day;
give it a versioned name or an `ETag`. Small change, in `withSecurityHeaders` or the asset path.

### 4. No way to know it is down

No uptime probe, alerts or named responders yet (readiness item 8). A free external probe on
`/healthz` and the home page, plus Cloudflare's usage notification near the request limit, is about
an hour of work.

### 5. Content is the product

Ghat coordinates are unsurveyed (O7), travel "how to reach" lines read "to be confirmed", several
helplines are labelled unverified, and the news strip is mostly months old. Start the requests to
the district, APSRTC and the railway now; see [public APIs](../research/PUBLIC_APIS.md).

### 6. Smaller items

| Item                  | Note                                                                                                                                                                                      |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Weather               | Add `If-Modified-Since` (MET terms); see the API note                                                                                                                                     |
| News route            | Parses three feeds (about 140 KB) on each request that misses; cache the result with the Cache API (works on custom domains). CPU time not measured against the 10 ms free limit          |
| Alerts                | NDMA SACHET feed is a cheap, high-value addition                                                                                                                                          |
| Directions            | Link-only Google Maps button per place, after coordinates are verified                                                                                                                    |
| `PROJECT_STATUS.md`   | 154 KB; every agent session pays to read it. Keep the summary and last few entries, archive the rest                                                                                      |
| Records that disagree | Status lists OQ-004 as remaining, but it is closed; status says "update through a reviewed PR", but `CLAUDE.md` says never use PRs; the readiness steps still say migrations 0007 to 0010 |
| Review                | Every release entry records "Independent reviewer: NONE". A second person on security-relevant changes is worth more than more tests                                                      |
| CSS budget            | 23.2 of 25 KB: remove or split before adding screens                                                                                                                                      |

## Suggested plan

| When                | Work                                                                                                              | Who                  |
| ------------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------- |
| This week           | Paid plan decision; uptime probe and alerts; send data requests; book security test, accessibility audit, counsel | Owner                |
| This week           | Immutable asset caching; offline copy of helplines and ghats                                                      | Agent, on owner's go |
| Next two weeks      | Rollback rehearsal; phone and slow-network test; two-account group check on production                            | Both                 |
| Before January 2027 | SACHET alerts; static assets bypass the Worker; load estimate against real traffic                                | Agent, after ADR     |
| Before June 2027    | Verified ghats and special services; kill-switch and deletion drills; freeze                                      | Both                 |
