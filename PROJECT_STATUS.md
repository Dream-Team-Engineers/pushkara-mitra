## STATUS AT A GLANCE — 2026-12-09 (production at release 20; the figures below are as of 2026-12-07)

## Icon layout (M8), ghat and bus station data — 12 Dec 2026

- **Source:** commit on `main` after `e6b2eec` (see git log); staging only. Production, flags and production database unchanged.
- **M8 bottom bar:** Home, Group, Menu (raised centre button), SOS, Profile. Events and Map moved into the new Menu screen (`/menu`), which holds every Quick Access tile from Home plus Map and Weather, then Safety notices, Settings, About, Privacy, Credits, Language and Share App. Home keeps its Quick Access tiles. The bar now also shows on Emergency, so the floating SOS button is gone. The "Me" tab keeps its existing "Profile" label and translations. New strings `nav.menu` and `nav.sosTab` (OQ-078). Two new line icons drawn by the agent (`nav-menu.svg`, `nav-sos.svg`). Not checked on a phone.
- **N2 (part):** Goshpada Kshetram Ghat moved from the shared Kovvur town point to the Goshpada Kshetram temple on OpenStreetMap (17.01621, 81.73717), still marked approximate. Leads for Kotilingala Revu and Gowthami Ghat are in `docs/content/ghat-coordinates-o7.md`; the other five shared-point ghats have no public map match. The Lead still has to confirm positions.
- **N4 (part):** the Travel guide names APSRTC's Rajamahendravaram bus station (Wikipedia and OpenStreetMap agree on its position); shuttles, road distances and traffic arrangements remain "Awaiting Official Announcement" (OQ-055).
- **Checks:** `npm run gate` passed (125 test files, 1636 tests; budget within limits; 175 routing cases).

## SOS delivery and NDMA alerts screen gaps — 12 Dec 2026

- **SOS delivery to a responder (gap 5)**: built, **off** (FLAG_SOS unset, `sosDispatch` literal `false`). Each SOS goes to one webhook set per environment (`SOS_RESPONDER_URL`, `SOS_RESPONDER_SECRET`, `SOS_RESPONDER_FORMAT`); nobody is named in code. With the flag on but no responder, the route refuses (503) and stores nothing. Unacknowledged reports are re-sent every 15 minutes for 2 hours; staff acknowledge on the admin dashboard's new SOS tab, recorded in `sos_audit` (migration 0018, not applied anywhere). No location is sent or stored. To switch on: Lead picks the receiver, owner decides OQ-035 and retention; steps in `docs/operations/sos-delivery.md`, ADR 0015 updated.
- **NDMA alerts screen (gap 3)**: the Safety notices screen (`/alerts`), the Home banner and Conditions already read `/api/public/alerts`; the "no screen reads it" notes were stale. Fixed: the screen now says "no official alerts in the last 6 hours" only when the feed was really read, and "no verified advisories" while it is off; alerts past their own expiry are dropped; the alert's optional details are checked. FLAG_ALERTS stays off until the owner decides labelling and records the feed's terms (OQ-051).
- New Telugu and Hindi strings need native review (OQ-078). Production migrations now pending: 0016, 0017, 0018.

## Staging deploy applies database changes — 11 Dec 2026

- **What changed:** at the owner's choice, `.github/workflows/deploy-staging.yml` now runs `wrangler d1 migrations apply DB --env staging --remote` before deploying the Worker, then lists the migrations. The first run (`4e91352`, run 48834425021) failed with Cloudflare error 7403: the CI token is not allowed to change D1, so `0017_river_gauge.sql` is still not on the staging database and that run did not deploy (staging stayed on `fe2d3826`). The step now warns instead of stopping the deploy, until the token gets D1 edit access (owner, in the Cloudflare dashboard) or someone runs the command by hand. `npm run db:apply:staging` does the same by hand.
- **Not changed:** production migrations stay a manual, owner-approved step (`npm run db:apply:production`); a new guard in `tests/guards/migrations.test.ts` fails if any workflow applies migrations to production, and checks staging applies them before the deploy. No flag changed.

## Map: railway stations, airport and bus stands — 11 Dec 2026

- **Source and environment:** commit on `main` after `af81faf`, deployed to staging by the "Deploy staging" workflow. Production not touched; no flag changed; no migration.
- **What changed:** the Map has a sixth chip, Travel, with 10 railway stations (Rajahmundry, Godavari, Kovvur, Nidadavolu Junction and six smaller stations), the Rajahmundry Airport terminal and 8 bus stands (APSRTC stations at Rajamahendravaram, Kovvur, Nidadavolu, Seethanagaram, Gokavaram and Polavaram, plus the Gokavaram and Kotipalli bus stands). Each pin shows a train, plane or bus icon and its kind in the label. The Travel page's train, bus and flight sections link straight to this view (`#/map?show=transport`).
- **Where the positions come from:** OpenStreetMap (ODbL), read from the map archive the site already serves (`web/public/maps/godavari.pmtiles`) by the new `scripts/build-transport-places.mjs`; no new data source and no network needed. Unverified like every other map place; not official guidance. The official APSRTC Rajamahendravaram bus station name stays "awaiting" on the Travel page (OQ-055).
- **Open:** native review of the new Telugu and Hindi labels (OQ-078). Legal sign-off: none (OSM attribution, OQ-036).
- **Rollback:** `git revert` the commit, or `npx wrangler rollback --env staging`.

## Merged: gap fixes from the 11 Dec code review — 11 Dec 2026

- **Source and environment:** branch `dev1/launch-tasks-2026-12-11`, second commit `af81faf`, merged to `main` on 11 Dec and deployed to staging by the "Deploy staging" workflow (check, browser smoke test and `/healthz` passed; Worker version `11fa36c7-02fb-4daa-9bba-fe57c0fb4135`). Production not touched; no flag changed in any environment; no migration applied anywhere (0017 is not on the staging database yet). The three rate-limit bindings were accepted on deploy.
- **Ghats banner river wave:** no longer a fixed "Rising" wave. It shows the most severe official gauge reading, or a flat "no data" line while the river service is off (`web/src/features/ghats/GhatsHero.tsx`, new test).
- **Request limits:** `/api/v1` (groups, messages, partners) and SOS now use Workers rate-limit bindings when present, like sign-in already did. `wrangler.toml` adds `AUTH_RATE_LIMIT` (30/min), `API_RATE_LIMIT` (60/min) and `SOS_RATE_LIMIT` (10/min) to preview, staging and production, each with its own `namespace_id`. Counted per Cloudflare location across Worker copies, not worldwide; takes effect on each environment's next deploy. Free-plan availability is not stated by Cloudflare; the in-memory limiter remains the fallback. Guard: `tests/guards/rate-limits.test.ts`.
- **River level feed:** a second source beside `RIVER_FEED_URL`: staff copy the CWC daily bulletin into the CMS Sheet tab `river_gauge`, the 15-minute cron stores it in D1 (new migration `0017_river_gauge.sql`, not applied anywhere), and `/api/public/river` serves readings up to 12 hours old. Runs only with `FLAG_RIVER` on (off everywhere). Staff guide: `docs/operations/river-gauge-sheet.md`. Source decision still OQ-053.
- **Size budget:** the unused Roboto font (the 10 Dec theme moved Latin text to Inter) is removed from the built app and the service-worker download; first-visit estimate 297.7 KB to 277.9 KB of 300.
- **Database:** `0016_group_request.sql` is still applied to staging only; `npm run db:pending:production` lists what production lacks and `npm run db:apply:production` applies it, on the owner's go. New guard `tests/guards/migrations.test.ts` keeps numbers unique (the applied 0012 pair is allowed) and new files expand-only.
- **Production deploys:** proposal to deploy production from CI on a tag with owner approval and a migration check: `docs/proposals/PRODUCTION_CI_DEPLOY.md`. The live workflow stub is unchanged.
- **Tests and docs:** coverage now counts the frontend, with floors set just under today's figures (statements 65.9%, branches 60.3%, functions 56.7%, lines 67.9%); README has setup and release steps; stale "not pushed" notes below corrected (those commits are on `main`).
- **Ready but waiting on a yes:** flag changes for culture, alerts, river and weather, with what each still needs: `docs/operations/flag-release-plan-2026-12-11.md`. Help points, crowd levels and SOS stay off (list fix, Lead decision on reporters, SOS delivery not built).
- **Tests (Linux cloud machine, 11 Dec 2026):** `npm run gate` exit 0: lint, typecheck and format clean; 119 test files passed, 1590 tests passed; size budget within limits; 175 routing cases passed. `npx vitest run --coverage` passed its new floors. `wrangler deploy --dry-run` for preview, staging and production accepted the three rate-limit bindings. `npm run smoke:web` not run here (no Chrome on this machine); CI runs it. Not checked by sight on a phone.
- **Rollback:** do not merge, or `git revert` the commit.

## Merged: Dev1 launch tasks N12, N9, UI2 (M3 and M4 checked) — 11 Dec 2026

- **Source and environment:** branch `dev1/launch-tasks-2026-12-11` commit `8e02460`, merged to `main` on 11 Dec and on staging with `af81faf`. Production not touched, no flag changed in any environment.
- **N12 (prototype leftovers):** confirmed off. Production sets none of `FLAG_PILGRIM_PASS`, `FLAG_SOS`, `FLAG_PHOTO_UPLOAD`, `FLAG_MISSING_PERSON_REPORTS`, `FLAG_PAYMENTS`, `FLAG_DONATIONS`, `FLAG_CROWD`, `FLAG_HELP_POINTS`, and the frontend keeps Pilgrim Pass, SOS dispatch, photo upload, missing persons, partner contact forms, payments and donations as literal `false`. New guard `tests/guards/v1-scope.test.ts` pins all of this.
- **N9 (help points):** kept off in production (pinned by the same guard). The district Hospitals list (eastgodavari.ap.gov.in, public utilities) is the likely official source, but it could not be read from the agent's environment, so the data was not changed.
- **M3 (rituals):** the 6:45 PM Pushkar Ghat harathi added in `0b144e4` is the only timing on the district Cultural Tourism page (OQ-081 updated). No official Pushkaralu 2027 ritual schedule found.
- **2026-12-18 (chat rooms, server only):** owner chose Option C, 18+ only, GKM Raju as moderator, first names shown (OQ-087). Built for staging behind `FLAG_CHAT_ROOMS`: room directory, names from fixed keys (theme + event, ghat or place + number), 25 per room, one room per person, agreement `room-1`, 3-day places, erasure (migration 0019, ADR 0025, DI-30, CON-10). Each room has a share code (R plus seven characters, members only) and can be joined by code. No typed text.
- **2026-12-18 (chat rooms, app screen):** Group area gets a "My group | Rooms" switch (staging build only, `VITE_CHAT_ROOMS`). Rooms screen: theme chips, event/ghat/place picker, agreement tick before joining, join by code, open-rooms list with counts, own room card with code, Copy code, Share room details, Leave. Telugu and Hindi room strings are mine and need GKM Raju's review. `npm run gate`: 129 files, 1687 tests, size budget within limits. Not run on a device; staging routes not confirmed live.
- **2026-12-18 (Chat Rooms, typed chat):** tab renamed Chat Rooms; option buttons now share `ModeButtons` (Travel style; design rule in CLAUDE.md). No owners or leaders. Chat screen: small type, replies, switch-room icon with a leave prompt, three-dots menu (share, copy code, report a person from a list, leave), rules above the composer. Server: messages (300 characters), filter, slow-mode, three reporters remove a person and lock them for 24 hours, admin Chat tab to continue or revoke, retention until the purge date (migration 0020, notice `room-2`, `FLAG_CHAT_MESSAGES`, OQ-088). `npm run gate`: 132 files, 1722 tests, size budget within limits (first visit 282.0 of 300 KB). NOT done: migration 0020 not yet applied to the staging database (CI token cannot); not run on a device; staging routes and the live admin Chat tab not confirmed; counsel has not reviewed; word lists and te/hi strings need GKM Raju.
- **2026-12-15 (N4, weather label):** N4 searched again: no official shuttle, bus-station or traffic details, so `travelGuide.ts` is unchanged and N4b stays blocked; date mismatch on the district page recorded in OQ-055. Weather card now shows an unverified label. `npm run gate` run after both changes (see commit).
- **2026-12-15 (Capacitor, ADR 0024):** Capacitor 8.7.1 added; `android/` project generated; `native` build mode, API-origin layer, native CSP, manual debug-APK workflow. `npm run gate`: 127 files, 1649 tests passed. Not run: any Gradle or APK build (no Android SDK here), device or emulator, the workflow itself. See OQ-086 for what is missing (sign-in, map, push, location).
- **2026-12-14 (later, local commit):** helplines verified-only (OQ-084), green Group tile fixed (position-based `.is-primary` rule), Advertise tab audience strip and samples (OQ-085). `npm run gate` run before the last CSS tweak: 125 files, 1637 tests. Advertise viewed in en/te at phone width on a local build; Group screen not viewed (needs sign-in).
- **2026-12-14 (tester readiness, local commit, not yet pushed):** N7 confirmed already done (river strip removed in `76b1c47`). N3: Updates tab hidden outside staging (`VITE_UPDATES`, flag `UPDATES_TAB`); Panchang note now says approximate (te/hi need native review). OQ-083. `npm run gate`: 125 files, 1637 tests passed. Not run: phone check, release build view, `smoke:web` (WebGL2 failure known on baseline). `npm audit`: 5 moderate, all in build tooling (css-what via @preact/preset-vite), none in shipped code; fix needs a breaking upgrade, left open.
- **M4 (Stays links):** done in `0b144e4`; photos and booking links still wait on OQ-077; production deploy waits on the owner.
- **UI2 (theme pass):** Help, Alerts and Settings sub-headings now use the shared sub-heading style (`section__title`); the Help location toggle's "on" colour is the theme brown instead of green; About's menu icons use the shared 44 px icon badge. Partner and Volunteers already used the shared styles; no change. Map left as it is. Unused `.sf-heading` and `.fg-contacts-title` rules removed.
- **Blocked:** N2 (update) waits on the Lead's coordinates (`docs/content/ghat-coordinates-o7.md` still empty); N4b waits on N4 (OQ-055); N8c waits on N8a and N8b and the owner's go-ahead; N13d and N13f wait on N8c, N13e and a live environment.
- **Tests (Linux cloud machine, 11 Dec 2026):** `npm ci`, then `npm run gate`: lint, typecheck and format clean; 115 test files passed, 1569 tests passed (18 in the new guard); build done; size budget within limits (all CSS 34.4 KB of 40, first-visit estimate 297.7 KB of 300, initial JS 56.3 KB); 175 routing cases passed. Not checked by sight in a browser or on a phone.
- **Rollback:** do not merge the branch, or `git revert` its commits.

## Staging: two Telugu and Hindi wording changes — 11 Dec 2026

- **Source and environment:** commit `63bec88` on `fix/smoke-test-public-api-404` (now on `main`). Staging only, `npm run ship:staging` (113 test files passed, 1 skipped; 1514 tests passed, 24 skipped); Worker version `b6c162e1-c300-47ab-ba22-2c84a1efa8ae`. Production not touched.
- **Checked:** `/healthz` `{"status":"ok"}`; the live Telugu and Hindi scripts contain the new wording. The Lead reported the phone test successful on 11 Dec, before this change.
- **Rollback:** `npx wrangler rollback e766d37d-62b4-425c-9a99-bab31984b42f --env staging`.
- **Open:** the wording came from an AI check; native review still needed (OQ-079). Legal sign-off: none.

## Staging: shorter sign-in page — 11 Dec 2026

- **Source and environment:** commit `ee70958` on `fix/smoke-test-public-api-404` (now on `main`). Staging only, `npm run ship:staging` (113 test files passed, 1 skipped; 1514 tests passed, 24 skipped); Worker version `e766d37d-62b4-425c-9a99-bab31984b42f`. Production not touched.
- **Checked:** `/healthz` `{"status":"ok"}`; the live sign-in page at 390 px shows the title, the age and consent boxes, the Google button, Continue as guest and Privacy, with no script errors. Google sign-in itself not tried.
- **Rollback:** `npx wrangler rollback 42f5f90e-1d07-41ec-a419-f564169f7071 --env staging`.
- **Open:** the consent wording still waits for legal review (the line saying so now shows on My Profile only). Legal sign-off: none.

## Staging: optional sign-in screen at launch, Panchang reference tests, layout fixes — 11 Dec 2026

- **Source and environment:** commit `4e365ac` on `fix/smoke-test-public-api-404` (now on `main`). Staging only, `npm run ship:staging`; Worker version `42f5f90e-1d07-41ec-a419-f564169f7071`. Production not touched.
- **Checked:** gate 113 test files passed, 1 skipped; 1514 tests passed, 24 skipped. After deploy `/healthz` `{"status":"ok"}`; the live entry script matches the local build; Sign in, Ghats, Weather and the introduction load at 390 px in headless Edge with no script errors; the introduction's Skip leads to sign-in; the Ghats filters fit.
- **Rollback:** `npx wrangler rollback fdd84cf7-d9ab-4776-9ba2-331b4b01ae6c --env staging`.
- **Open:** Google sign-in on the new screen not tried; not checked on a real phone; te/hi strings need native review (OQ-079); consent wording on the sign-in controls is still waiting for legal review. Legal sign-off: none.

## Staging: river strip removed, live-location wording hidden where it is off — 11 Dec 2026

- **Source and environment:** commit `76b1c47` on `fix/smoke-test-public-api-404` (now on `main`). Staging only, `npm ci` then `npm run ship:staging`; Worker version `fdd84cf7-d9ab-4776-9ba2-331b4b01ae6c`. Production not touched.
- **Checked after deploy:** `/healthz` `{"status":"ok"}`; the live entry script matches the local build; Group, Help, Conditions and Map load in headless Edge with no script errors; no wave strip. Staging keeps live location on, so its wording is unchanged there.
- **Rollback:** `npx wrangler rollback ea71eb0b-ca27-40f0-b799-279a1f83a5a2 --env staging`.
- **Database:** `0016_group_request.sql` (added 9 Dec, not applied by the deploy) was then applied to staging D1 with the Lead's go-ahead; `wrangler d1 migrations list --env staging --remote` reports no migrations to apply. Join requests were not tried afterwards.
- **Open:** New te/hi strings need native review (OQ-079). Not checked on a real phone. Legal sign-off: none.

## Staging: dependency update, one theme across the screens, new Groups, Events and Profile layouts — 10 Dec 2026

- **Source and environment:** commits `5f2e61b`, `d5c7712`, `e4a60dd`, `d302f20`, `fa3e805`, `c503a8b` and `5adb821` on `main` (pushed, no PR, no branch). Staging only, deployed by the `Deploy staging` workflow after each push; the last run is 48595344338 on `5adb821`. Production not touched (still release 20). Owner's requests, 10 Dec 2026, in chat.
- **N11 (Dependabot) done.** PRs #134 and #137 were already closed; Dependabot had replaced them with #138 (5 GitHub Actions updates, all pinned to full SHAs) and #139 (12 npm updates: maplibre-gl 6.20.0, vite 8.4.1, vitest 5.1.2, eslint 10.16.0, prettier 3.10.2 and others). Applied as one normal commit (`5f2e61b`). `npm audit` still reports 5 moderate findings, all through `css-what` in `@preact/preset-vite` (build tooling only); the only offered fix is `npm audit fix --force`, which downgrades `@preact/preset-vite` to 2.9.4, so it was not run. Dependabot's own `css-what` update run failed. Decide whether to accept this as a known build-time finding.
- **What changed (screens):**
  - **Weather** opens as a pop-up card built from the Panchangam card (same dialog, sizes and colours): now, high and low, sunrise and sunset, humidity, wind, pressure, the next 8 hours and 7 days, MET Norway credit. `/weather` shows the same card; the old weather screen and `weather.css` are removed.
  - **Home:** the sponsored strip (sample ads, staging only) sits under the countdown card, above Quick Access. Quick Access now ends Partner with us, Advertise, Volunteers (9 tiles; a megaphone icon for Advertise, `web/public/design/home/advertise.svg`, drawn by the agent in the style of the other tile icons).
  - **Groups:** the empty-state card is "Create / Join Group" and the create form and the join-with-code form sit under it on the same screen. The "+" button and the separate form screen are gone.
  - **Events / Rituals / Must visit places:** three options in the Train / Bus / Flight style. Events: schedule, upcoming events, official videos, news. Rituals: ritual timings, today's Panchangam, ritual cards, Find Verified Pandits. Must visit places: Tourism specials (also still on Travel), landmarks, culture. Page title string `fg.cu.title`; the Home tile and bottom bar keep "Events / Rituals".
  - **Profile:** the account card is first, the menu rows follow it, Volunteers is removed from Profile (it is on Home). Advertise is still a Profile row as well.
  - **Travel:** the "How to reach Rajamahendravaram" label is lifted clear of the bridge picture.
  - **Map:** left as it is, at the owner's request.
- **What changed (one theme, owner-approved numbers):** page title Playfair Display 700, 30 px, brown; sub-heading Inter 700, 15 px, dark, no rule (Home's style, owner's choice); icon badge 44 px, 14 px corners, cream-orange with a brown icon; option buttons in the Train / Bus / Flight style (cream fill, brown outline when selected) for Stay chips, Groups tabs, Ghats pills and dropdowns, partner and group choices, and the language choice rows. About 30 dark-green accents are now the brown theme colour (the green ghat pin on the Map is kept); Events and the Create card are no longer green; the navy and saffron icon variants are removed. Old duplicate definitions were deleted, so the CSS did not grow.
- **Passed before each push:** `npm run check` in PowerShell (lint, typecheck and format clean; 112 test files passed, 1 skipped; 1500 tests passed, 24 skipped; the count was 1492 before this work). Build and `node scripts/measure-web-bundle.mjs`: all CSS 34.3 KB (limit 40), first-visit estimate 297.4 KB (limit 300; only 2.6 KB of room left), initial JS 56.1 KB. CI after each push: CI, Security, Supply chain, Scorecard and Deploy staging all succeeded on all seven commits.
- **Environment note:** the web tests fail in Git Bash (76 files, "Cannot read properties of undefined (reading 'config')"), also on the old dependency versions; they pass in PowerShell. Run checks in PowerShell.
- **Not tested:** no screen was opened in a browser or on a phone (no browser tool was available), so every layout change above is unchecked by sight: the weather card, Home tiles and sponsor strip, Groups, Events options, Profile order, Travel label, language choice, title and icon sizes, and long Telugu or Hindi titles in the top bar. `/healthz` was not checked by the agent. Not yet reviewed one by one: Help, Alerts, About, Settings, Partner and Volunteers pages (they take the shared styles but their own cards were not gone through).
- **Open (NEEDS REVIEW):**
  - Telugu and Hindi strings written by the agent: "Create / Join Group", "Must visit places", the Events page title (OQ-078; they join the OQ-059 native review, V2).
  - M4 (Stays photos, booking link, maps link) is blocked: the app shows type drawings (OQ-074, source unknown) and OpenStreetMap listings with no photos or booking links. The owner must choose where hotel photos and booking links come from (OQ-077). A maps link and an OpenStreetMap website link could be added without that decision.
  - OQ-076 (tourism list, descriptions, photo licences) now also covers the Events page.
  - Legal sign-off is not recorded for this work (last recorded: 0 of 5 gates).
- **Rollback:** `git revert` the seven commits above (newest first), then `npm run ship:staging`; or `npx wrangler rollback <previous version id> --env staging` (list versions with `npx wrangler deployments list --env staging`). No migration.

**Checklist stays at 20 of 28 (71%): nothing here closed a launch-readiness item. Engineering readiness and legal sign-off stay separate: legal sign-off is 0 of 5 gates on record.**

## Production release 20: redesigned screens and weather screen, size check skipped — 9 Dec 2026, 1:19 AM IST

- **Source and environment:** commit `b1ee7e4` on `main` (pushed), production. App Worker `pushkara-mitra-production` version `f2b8a362-d8af-4c02-b4dc-0018cee26070`; previous `2cd1e009-46bf-4316-8066-d29836379ad2`. Admin Worker not redeployed. Owner's go given in chat.
- **Database first:** `0012_group_code_version.sql` and `0015_group_notice.sql` applied to the production D1; `migrations list` then showed none pending, and the new column and table were read back.
- **Also new to production since release 19:** commit `75046d6` (account deletion, adult sign-in consent, group join codes). Group messages stay off.
- **Passed before upload:** `npm ci`, `npm run check` (112 test files passed, 1 skipped; 1492 tests passed, 24 skipped), `npm run test:routing` (175 cases), release build.
- **Failed or skipped, owner's choice:** the size budget (all CSS 33.7 KB, limit 25; default-language fonts 208.3 KB, limit 100). Uploaded with `npx wrangler deploy --env production`. Browser smoke test: 40 checks passed, 2 failed (a 404 from `/api/v1/partners/business/list` on the test server, which answers 200 on production; the Hindi font downloads on the Telugu Home screen). CI and Deploy staging for `b1ee7e4` failed; the CI log shows the size budget.
- **Verified after deploy:** `/healthz` answers `{"status":"ok"}`; the new Home and weather screens render and load the new build. Not tested: signed-in screens, account deletion, group join codes, a real phone.
- **Legal sign-off:** not recorded for this release (last recorded: 0 of 5 gates).
- **Rollback:** `npx wrangler rollback 2cd1e009-46bf-4316-8066-d29836379ad2 --env production`. Both migrations only add, so no database step.

**Overall: about 71% finished, about 29% left** (20 of 28 checklist items, up from 18 of 28 on 2026-11-29). This counts checklist items, not hours of effort; it is the agent's estimate and the owner decides what counts as done.

| Part                                                         | Done   | Left              | Finished           |
| ------------------------------------------------------------ | ------ | ----------------- | ------------------ |
| A. Product build, v1 scope (12 items)                        | 12     | 0                 | **100%**           |
| B. Launch readiness: resources, checks, approvals (16 items) | 8      | 8 (2 partly open) | **50%** (50% left) |
| **Both together (28 items)**                                 | **20** | **8**             | **71% / 29%**      |

## Staging: new nav, Events tab, Tourism specials, group rules, warm theme — 9 Dec 2026, 8:44 PM IST

- **Source and environment:** commit `e21da42` on `main` (pushed, no PR), rebased onto upstream `18d6197`. Staging only, deployed by the `Deploy staging` workflow run 48333670406; production not touched. An earlier local staging upload of the same work (version `e567d93f-323d-4412-89b9-5de02f35a5c3`, built before the rebase) was replaced by this one.
- **What changed (owner request, 9 Dec 2026):**
  - **Bottom nav:** Home, Events, Group (raised centre button), Map, Profile. Alerts left the bar (still on the Home bell); Pilgrim Pass stays on the Home grid and Profile. The More sheet is gone: About / Contact, Advertise, Volunteers, Privacy and Share App are rows on Profile.
  - **Events / Rituals screen** (was Culture / News): one page, in order: programme by date and time, rituals, culture, news. The Home card is renamed, and the Home "Festival Updates" card shows the events of the day (or the next day that has any).
  - **Travel:** Tourism specials added: 7 spots (Dowleswaram Barrage, Havelock Bridge, Papikondalu, Pattiseema, Antarvedi, Draksharamam, Maredumilli), each with a Google Maps directions link (no location read) and a Wikimedia Commons photo (CC BY or CC BY-SA, credited on screen and in `web/public/tourism/CREDITS.txt`). The Travel guide itself is behind `VITE_TRAVEL_GUIDE`, so staging only.
  - **Groups:** before sign-in only Create and Join show (each goes to sign-in). Inside a group the Create card and "+" are hidden, so no second group without leaving. The group opens with the members and Leave, Make admin and Remove already shown. Leave, remove and transfer already existed in the Worker; no Worker or database change.
  - **Theme:** the old green and teal colours are replaced by the Home amber-brown across the shared styles, tokens, group radar and map.
- **Sample data:** `web/src/shared/data/programme.ts` holds labelled sample entries (26 Jun to 7 Jul 2027), shown in staging only; production shows "No programme has been announced yet". Nothing is presented as official.
- **Passed before push:** `npm run gate` on the rebased code (lint, typecheck, 112 test files passed with 1 skipped, 1492 tests passed with 24 skipped, build, size budget within limits, 175 routing cases). CI after push: Deploy staging, CI, Security, Supply chain and Scorecard all succeeded.
- **Verified after deploy:** staging `/healthz` answers `{"status":"ok"}`; the home page and `/tourism/dowleswaram.jpg` answer 200. Not tested: the new screens in a browser or on a phone, signed-in group screens (leave, make admin, remove), the prototype group screen (still the old flow).
- **Budgets:** upstream raised CSS to 40 KB and fonts to 250 KB (`2437230`); `docs/frontend/budgets-and-licences.md` now matches the script.
- **Open (NEEDS REVIEW):** OQ-075 (sample programme, and the new Hindi and Telugu strings written by the agent) and OQ-076 (tourism list, descriptions, photo licences). Legal sign-off is not recorded for this change (last recorded: 0 of 5 gates).
- **Rollback:** `git revert e21da42`, then `npm run ship:staging`; or `npx wrangler rollback <previous version id> --env staging` (list versions with `npx wrangler deployments list --env staging`). No migration.

## Staging deploy: working tree on top of `8719cb4`, size check skipped — 9 Dec 2026, 1:08 AM IST

- **Source:** commit `8719cb4` on `main` **plus uncommitted changes**, so no single commit rebuilds this version. Staging only; production not touched.
- **Result:** `pushkara-mitra-staging` version `91388086-6427-4a28-8218-c6387cb497d1`. Migration `0015_group_notice.sql` was applied to the staging D1 first. `FLAG_GROUP_MESSAGES` is on in staging.
- **Passed before upload:** `npm ci`, `npm run check` (112 test files passed, 1 skipped; 1492 tests passed, 24 skipped), `npm run test:routing` (175 cases), staging web build. Run in a clean copy of the working tree.
- **Skipped, owner's choice ("Deploy as is"):** the size budget, which fails: all CSS 33.7 KB (limit 25; 24.0 at `8719cb4`), default-language fonts 208.3 KB (limit 100; same at `8719cb4`). Uploaded with `npx wrangler deploy --env staging`, not `npm run ship:staging`. Settle this before any production release.
- **Verified after deploy:** `/healthz` answers `{"status":"ok"}`; the home screen renders and loads the new build. `/api/public/alerts` answers 404 because `FLAG_ALERTS` is off. Not tested: group messages, signed-in screens, a real phone.
- **Rollback:** `npx wrangler rollback fab379e3-5edf-45de-a962-d51da967e155 --env staging`. Migration 0015 only adds, so no database step.

## DAY UPDATE — 7 Dec 2026: production releases 18 and 19, no PRs

Checklist stays at 20 of 28 (71%): nothing today closed a launch-readiness item by itself. Legal sign-off stays 0 of 5 gates.

- **Release 18 (Conditions merged into Ghats; Partner card in Quick Access).** Source `added80` on `main` (pushed). Staging version `ab953adf-81f1-4cd8-a800-89fc3ac79b3d`; production version `bc44a269-2443-4ffd-91ae-a6f493f14042`. The Conditions card is gone from Home; a "Partner with us" card replaces it; Partner is removed from the More sheet. The weather, river gauge and safety notes now sit under the ghat list on the Ghats tab (the empty Stay and Parking tiles were dropped). The `/conditions` route still exists for old links. The `VITE_CONDITIONS_LIVE` gate no longer hides these notes on Ghats; each live feed has its own flag. Closes M5; M8 (icons) partly done. Rollback: `npx wrangler rollback 816807a1-f120-4de2-8724-a75cbf3563f9 --env production` (release 17).
- **Release 19 (Partners separate from Volunteers).** Source `c3455c0` on `main` (pushed). Migration `0014_business_partners.sql` (tables `business_profile`, `business_listing`; expand-only) applied to the staging and production D1 first and checked with `migrations list`, then code shipped. Staging: app `20b40284-b47a-4f28-916b-83541238a8a1`, admin `fa8faac7-524e-4db3-97cc-3ccf608ba38c`. Production: app `2cd1e009-46bf-4316-8066-d29836379ad2`, admin `11ac374e-40a3-4aa5-bc85-6c551a88f0f6`. Rollback: `npx wrangler rollback bc44a269-2443-4ffd-91ae-a6f493f14042 --env production` (release 18); no rollback version recorded for the admin Worker.
  - **What changed:** Volunteers is volunteer only (availability, notifications, updates; the change-role box is gone). Partner with us is for Pandit, Shop owner, Small business owner and Other: a fixed service list per category, one or more ghats with a date range each (up to 10 places per person), name and email from the person's own Google sign-in, separate staff approval, and a listing on each Ghat card ("Partners at this ghat": name, category, service, dates; no contact detail). The admin Partners tab has a "Business partners" section with Approve, Reject and Suspend. A person can be both a volunteer and a partner.
  - **Data:** DI-27 added (NEEDS REVIEW, OQ-024, OQ-045). Rejected registrants lose name and email after 30 days; all business rows go on 14 Jul 2028 and on account erasure. Existing priest/vendor/moderator rows in the volunteer table were not migrated; none were checked for in production.
  - **Tested:** `npm run check` in PowerShell: lint, typecheck and format clean, 109 files passed (1 skipped), 1443 tests passed (24 skipped); 7 new worker tests in `tests/worker/business-partners.test.ts`. Not tested: the screens in a browser, and the admin approval flow on staging or production.
  - **Verified after deploy:** staging and production `/healthz` answer `{"status":"ok"}`; the public list `/api/v1/partners/business/list` answers `{"listings":[]}` on both.
  - **Open:** the owner's end-to-end check (register, staff approve, listing on Ghats) is not recorded yet. The new Telugu and Hindi strings (about 40, including the reworded `pv.intro`) are drafts by the agent and join the OQ-059 native review. Partners have no phone or other contact detail, so pilgrims can see them but not reach them; adding one needs a privacy decision from the owner.
- **A1:** production admin Worker redeployed 7 Dec 2026 (version `11ac374e`); `/api/health` was not checked.
- **Still open from 6 Dec:** N8a steps 8, 9, 10 on staging; Lead decisions N3, N7, N15a to N15c, N13e, N2 coordinates, M6; Dev1 M4, N11, N12. Staging was redeployed twice today, so rerun any staging step on the new build.

**Plan for tomorrow (8 Dec 2026), Day 2:** owner end-to-end check of the partner flow; native review of the new te/hi strings; M4 (Stays deploy to production, apply any migration first); N11 and N12; N8a steps 8 to 10; M6 decision; the Day 2 items in the task doc.

**Engineering readiness and legal sign-off stay separate: legal sign-off is 0 of 5 gates on record.**

## DAY CLOSE AND PLAN FOR TOMORROW — 6 Dec 2026, 11:25 PM IST

**Today (6 Dec 2026): production releases 16 and 17, no PRs.** Checklist stays at 20 of 28 (71%): nothing today closed a launch-readiness item. Legal sign-off stays 0 of 5 gates.

- **Done and checked:** daily sweep ran (V1, Cloudflare Cron events, Success, no row counts); owner phone check of production (N5b all screens; N5a Map and Group owner view); low-end phone test on a weak network (N13c, owner statement, time not recorded); Connection lost message hidden while live sharing is off (G2); Make owner (G1); Removed people and Allow back with a clear message for the removed person (G3). Release 16 `0e161f0`, release 17 `e7337ba`.
- **N8a (staging live-location test):** step 7 (owner removes a member) passed; steps 8 (deny location permission), 9 (airplane mode) and 10 (Growth tab counts) are open. The task text said "steps 9 to 12"; the plan file numbers them 7 to 10.
- **Meeting minutes added to the task doc** as M1 to M8 (UI/UX theme, login with splash, rituals, Stays optimisation, Conditions card into Ghats, web app vs Android/iOS decision, refresh rate [owner says = the Connection lost fix, done], icon layout). M7 closed; the rest open.
- **Incident:** release 17 code reached production before its migration (see that entry); fixed within minutes by the owner applying 0013. Rule from now on: apply the production migration, check `migrations list`, then ship.
- **Task doc:** "Pushkara Mitra: Pending Tasks Till Launch" has the plan by person and completion times.

**Plan for tomorrow (7 Dec 2026), Day 1**

1. **Lead:** N3 (Updates tab), N7 (Conditions strip; M5 waits for it), N15a to N15c (Google billing, Sheet owner, which new screens stay), A1 (production admin Worker redeploy), N13e (UptimeRobot recipient, phone app, named responder), N2 ghat coordinates (input), M6 decision (web app or Android/iOS, all).
2. **Dev1:** M4 (Stays optimisation deploy to production), N11 (Dependabot #134 and #137, npm audit), N12 (confirm prototype features stay off).
3. **Dev2:** N8a steps 8, 9, 10 on staging (the owner runs them; the agent records results).
4. **Open question for the owner:** with live sharing off every member reads "Not online now"; hide that line too? And check whether the owner's screen refreshes by itself when a removed person rejoins (screenshot suggested not, unconfirmed).
5. **Native review (OQ-059):** now nine new Telugu and Hindi strings since 4 Dec (four Make owner, five Removed people), all drafts by the agent.

**Engineering readiness and legal sign-off stay separate: legal sign-off is 0 of 5 gates on record.**

## Production release 17: owner can allow removed people back; removed person is told why — 6 Dec 2026, 11:07 PM IST

- **Source commit:** `e7337ba` on `main` (pushed). Staging: version `79e85831-a6be-46f6-b453-e2bb087c1b16` (migration 0013 applied to the staging D1 first). Production: version `816807a1-f120-4de2-8724-a75cbf3563f9`, created 6 Dec 2026, 11:07 PM IST, deployed by the owner from their own terminal.
- **Why:** the owner's staging test of N8a step 7 (owner removes a member) passed, and showed two gaps: the removed person only saw "The code is not valid or has expired", and the owner had no way to let someone back in.
- **What changed:** migration `0013_group_block_name.sql` adds `group_block.display_name` (first name kept at removal, owner-only); `GET /api/v1/groups/{id}/removed` and `POST /api/v1/groups/{id}/allow` (owner only, by handle); a join by a removed person now answers 403 `REMOVED` and the screen says to ask the owner; the owner sees a "Removed people" list with **Allow back**. Allowing back lifts the block only; the person rejoins with the same code. Data inventory DI-24 updated (NEEDS REVIEW). Five new te/hi strings are drafts and join the OQ-059 native review.
- **Tested:** `npm run check` in PowerShell: lint, typecheck and format clean, 108 files passed (1 skipped), 1434 tests passed (24 skipped), 3 new (worker test for list and allow-back permissions, two client tests). The existing removal test was changed from 400 to 403 `REMOVED`.
- **Incident, same night:** the production migration was applied **after** the code deploy (the automated permission check blocked the agent's migration command; the owner ran the deploy first, then the migration). Between about 11:07 PM and the moment the owner applied the migration (before 11:11 PM IST per the migration list), production Remove would have failed and the removed list would not have loaded. No other screen was affected. Lesson: apply the production migration, check `migrations list`, then ship.
- **Verified after deploy:** production `/healthz` `{"status":"ok"}`; both new routes answer 401 without sign-in; `wrangler d1 migrations list --env production --remote` reports "No migrations to apply" (checked 11:11 PM IST). **Phone check on production, 6 Dec 2026, about 11:18 PM IST (owner, screenshot, "working"):** the owner's screen showed the "Removed people" list with the removed person's first name and **Allow back**; the other phone showed the person back in the group as a plain Member (2 of 10) after being allowed back. The screenshot does not show the message the removed person sees on a join attempt (that was seen as the old generic error on a different-site test, see below). **Observation:** in that screenshot the owner's screen still showed 1 of 10 and the removed list after the person had rejoined, so with live sharing off the owner's screen does not refresh by itself when someone rejoins (not confirmed; may be screenshot timing). Earlier the same night a join "failed" only because the two phones were on different sites (staging group code tried on production); the staging database showed the group, invitation and block list all healthy. N8a step 7 (owner removes a member) passed on staging earlier that night.
- **Rollback:** `npx wrangler rollback 587ff84c-51a0-4ae2-aaa0-4fb00bbe3c2c --env production` (release 16). The migration is expand-only, so release 16 runs fine against the new column.

## Production release 16: owner can make another member the owner; connection message hidden while live sharing is off — 6 Dec 2026, 10:15 PM IST

- **Source commit:** `0e161f0` on `main` (pushed). Staging deployed first (version `2567b750-eeef-4f7b-8902-e8c0863946e8`), then production (version `587ff84c-51a0-4ae2-aaa0-4fb00bbe3c2c`, created 6 Dec 2026, 10:15 PM IST, owner's go given in chat). No migration. Build number on the About line not checked.
- **Why:** the owner's phone check of production on 6 Dec found (1) no way to hand the group to another member when it is full, and (2) "Connection lost. Reconnecting…" always shown on the Members header. Cause of (2): production keeps `FLAG_GROUP_LOCATION` off on purpose, so the live address answers 404; the screen read that as a dropped network and retried every 5 seconds forever. (Read from the code; not reproduced.)
- **Transfer owner:** new `POST /api/v1/groups/{id}/transfer` (owner only, one batch so the group always has exactly one owner, same 404 for every refusal); **Make owner** button with a confirm step beside Remove on each other member's row; the live room clears the old owner's label. Telugu and Hindi strings are drafts and are added to the OQ-059 native review (four strings: `group.live.transfer`, `transferNamed`, `transferConfirm`, `transferNote`).
- **Connection message:** after a first failed connect the client sends one plain GET to the live address; 404 means live sharing is off, so the header shows nothing and retries stop. A real network drop still shows the message and keeps retrying.
- **Rename:** already present (pen beside the name, owner only); no change.
- **Tested:** `npm run check` in PowerShell before the Prettier fix: lint and typecheck clean, 108 test files passed (1 skipped), 1431 tests passed (24 skipped); then `npx prettier --write src/routes/v1.ts` and `npm run format:check` passed. Tests were not re-run after that formatting-only change. New tests: worker test `group-live.test.ts` (transfer permissions and one owner), `groupClient.test.ts` (transfer call, live-off probe).
- **Verified after deploy:** staging and production `/healthz` answer `{"status":"ok"}`; `/api/v1/groups/{id}/transfer` answers 401 without sign-in on both. **Phone check, 6 Dec 2026, 10:34 PM IST (owner, screenshot):** as owner on production the group card shows the rename pen and "Group Owner" badge, the other member's row shows **Make owner** and **Remove**, and the "Connection lost. Reconnecting…" line is gone; owner reported "all good". The owner then also tried **Make owner** on the phone and reported it worked (stated by the owner; no screenshot of the hand-over). The worker test also covers it.
- **Rollback:** `npx wrangler rollback 36ec8cb5-20a8-4fe8-90ec-f1b96bf6c687 --env production` (release 15, created 5 Dec 2026, 8:31 PM IST), or `git revert 0e161f0` and `npm run ship:production`.
- **Dev2 items closed on 6 Dec 2026:** V1 (the 03:30 UTC daily sweep ran, Success, in Cloudflare Cron events; the log has no row counts, so it shows the job ran without error, not what it deleted); N5 phone check of Map, Travel, Stay, Ghats, Help, Panchang, Conditions and Build line passed. The Group owner view (pen, Remove, Make owner) passed as owner on release 16 at 10:34 PM IST; the first test screenshots had shown a Member view after leave and rejoin, which is why the owner controls looked missing. The task table with completion times is in the shared doc "Pushkara Mitra: Pending Tasks Till Launch".
- **Open from this work:** with live sharing off, every member still reads "Not online now"; owner to decide if that line should also be hidden. Checklist stays at 20 of 28; legal sign-off stays 0 of 5 gates.

## DAY CLOSE AND PLAN FOR TOMORROW — 5 Dec 2026, 5 Dec 2026, 10:41 PM IST (build #514)

**Today (5 Dec 2026): 17 commits, production releases 13, 14 and 15, no PRs.** Checklist stays at 20 of 28 (71%): nothing today closed a launch-readiness item.

- **Pulled and cleaned up a collaborator's Google/CMS/push work (4 commits by "Aditya", 72 files).** Fixed its lint and format failures, wired the missing cron dispatch, then on the owner's instruction removed what was not needed: public browser push, Gemini helper, the unmounted staff write routes and the translate helper. Restored the partner-push guard and service worker to their ADR 0020 form. Kept: Sheet sync, public notices, YouTube list (off), new Alerts, Credits, Panchang and operator-card screens. OQ-056 and OQ-058 decided.
- **Content health on the admin Worker:** read-only `/api/health` behind Cloudflare Access; the shared `ADMIN_TOKEN` is gone. Deployed to the staging admin Worker only.
- **Google terms and cost re-read from Google's own pages** (OQ-057): two wrong claims corrected, one missing duty found (YouTube Terms of Service link and privacy wording); billing is needed only for Translation, and nothing starts it.
- **N1 recorded as owner statements:** "Dream Team Legal Council" and the Telugu/Hindi native review by GKM Raju, both 4 Dec 2026. Every gate stays NEEDS REVIEW.
- **CSS budget (N10) done:** All CSS 25.0 to 16.9 KB, now 17.1 KB gzip of 25.0.
- **Map fixes from the owner's screenshots:** zoom buttons bottom right at 44 px, scale bar and attribution clear, places sheet below the map, chip strip wraps. **Cards and strips made compact; group code now reads "CODE 88HU59EC" with Copy and Share beside it.**
- **Production releases:** 13 (7:37 PM IST, #510, with migration 0012 applied to production D1), 14 (7:47 PM IST, #512, Build line shows IST time and number), 15 (8:31 PM IST, #513, compact cards). Cloudflare refused a 4-schedule cron setup (Workers Free allows 5 per account); each environment now has 2 (daily sweep and one 15-minute job).
- **Owner settings:** 47 unused skills set to `name-only` in `~/.claude/settings.json` (backup beside it); no subagent change needed (only `web-fetch` used, already on Haiku).
- **Known slip:** commit `c77bc32` carries both the removal and a map fix under a map-only message; history was not rewritten.

**Plan for tomorrow (6 Dec 2026), in order**

1. **Check the daily sweep fired.** It runs at 03:30 UTC (9:00 AM IST) and deletes ended groups and the first names on them. Today's schedule change makes this the first run after it; confirm in the Cloudflare dashboard (Workers, pushkara-mitra-production, Triggers / logs) that it ran without error.
2. **Phone check of production** (this is N5, still open): Group (new code box, owner removing a member), Map (zoom, sheet, chips), Travel, Stay, Ghats, Help, the new Panchang card, and the Build line on About (should read like `a17cbda · 5 Dec 2026, 8:31 PM IST · #513` or newer).
3. **Owner decisions for N15:** attach Google billing at all (recommend not yet); who edits the Google Sheet and verifies rows (OQ-058); whether Alerts, Credits, Panchang and operator cards stay in production (they are live now) and who checks panchang values against an official almanac (OQ-059); counsel on YouTube terms before `FLAG_YOUTUBE`.
4. **Native review of the new te/hi strings** added after 4 Dec (OQ-059).
5. **Production admin Worker:** decide whether to redeploy it so `/api/health` works there too (needs the owner's go; staging admin already has it; production admin untouched).
6. **N2 ghat coordinates** (biggest accuracy gap) and **N3 Updates tab** decision, if the owner has time.
7. **Housekeeping:** Dependabot PRs #134 and #137 (close or apply by a normal commit), weekly `npm audit`, and the 28-item checklist: pick the next launch-readiness items (independent security test, accessibility audit, low-end phone test, kill-switch and deletion drills).

**Engineering readiness and legal sign-off stay separate: legal sign-off is 0 of 5 gates on record.**

## PROGRESS BY DAY — commits and PRs from git and GitHub, checklist % where it was recorded (2026-12-04)

The checklist figure (28 items: 12 build, 16 launch readiness) was first written on 2026-11-27, so earlier days have no recorded percentage and none is invented. The "cumulative commits" column measures **work done so far, not completion**: how much of today's 496 commits had landed by the end of each day. Commit counts are from `git log` at `4ff1873` (the 2026-12-04 row grows with every commit). In the PR column the number in brackets is how many PRs were opened that day (numbers in a range can be skipped by issues). PR figures are GitHub's: 124 pull requests numbered #1 to #137 (109 merged, 11-02 to 11-19). Since the owner's 2026-11-14 direction (no branches or PRs, commit to `main`) the only PRs opened after #129 are Dependabot's (#130 to #137); #134 and #137 are still open and untouched.

| Date       | Commits | Cumulative commits (share of 496) | PRs opened (numbers) | PRs merged | Checklist done (recorded) | What landed                                                                                                                                        |
| ---------- | ------- | --------------------------------- | -------------------- | ---------- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-02 | 10      | 10 (2%)                           | #1 to #8 (8)         | 3          | not recorded              | Repository, CI, security gates, first Worker                                                                                                       |
| 2026-11-03 | 32      | 42 (8%)                           | #9 to #19 (11)       | 14         | not recorded              | Preview and staging set-up, licence and supply-chain checks                                                                                        |
| 2026-11-04 | 35      | 77 (16%)                          | #20 to #41 (14)      | 10         | not recorded              | Deployment safety, review rules, open decisions                                                                                                    |
| 2026-11-05 | 30      | 107 (22%)                         | #42 to #52 (11)      | 13         | not recorded              | First public app and offline prototype                                                                                                             |
| 2026-11-06 | 7       | 114 (23%)                         | #58 to #61 (4)       | 2          | not recorded              | Labelled ghat drafts                                                                                                                               |
| 2026-11-07 | 13      | 127 (26%)                         | #62 to #65 (4)       | 7          | not recorded              | Mobile review UI merged to main                                                                                                                    |
| 2026-11-09 | 5       | 132 (27%)                         | #66 to #69 (4)       | 2          | not recorded              | Review fixes                                                                                                                                       |
| 2026-11-10 | 62      | 194 (39%)                         | #70 to #96 (27)      | 27         | not recorded              | New frontend served from the Worker; Ghats, Map, Group, Partners, Stay, Travel, Help and Updates screens                                           |
| 2026-11-11 | 20      | 214 (43%)                         | #97 to #105 (9)      | 8          | not recorded              | Approved-copy API (off), test fixes                                                                                                                |
| 2026-11-12 | 8       | 222 (45%)                         | #106 to #109 (4)     | 3          | not recorded              | Disabled Access token verifier                                                                                                                     |
| 2026-11-13 | 1       | 223 (45%)                         | —                    | 2          | not recorded              | One commit                                                                                                                                         |
| 2026-11-14 | 32      | 255 (51%)                         | #110 to #128 (19)    | 16         | not recorded              | Owner-approved ghats and event dates; staging and production deploy scripts; last big PR day (#110 to #128)                                        |
| 2026-11-15 | 52      | 307 (62%)                         | #129                 | 1          | not recorded              | Google sign-in, delete account, privacy screen; fonts; CI fixes; owner moves to direct-to-main                                                     |
| 2026-11-16 | 0       | 307 (62%)                         | #130                 | —          | not recorded              |                                                                                                                                                    |
| 2026-11-19 | 15      | 322 (65%)                         | —                    | 1          | not recorded              | Real map, Godavari Glass design, news feeds                                                                                                        |
| 2026-11-20 | 20      | 342 (69%)                         | —                    | —          | not recorded              | Owner ghat list on the map, accessibility contrast fixes, status document                                                                          |
| 2026-11-21 | 25      | 367 (74%)                         | —                    | —          | not recorded              | Real groups with live location (staging); crowd levels; helplines cleaned                                                                          |
| 2026-11-23 | 14      | 381 (77%)                         | #131 to #132 (2)     | —          | not recorded              | Staff admin dashboard; group code, name and roles                                                                                                  |
| 2026-11-24 | 21      | 402 (81%)                         | —                    | —          | not recorded              | Favourite ghats; volunteer reports polish                                                                                                          |
| 2026-11-25 | 5       | 407 (82%)                         | —                    | —          | not recorded              | Countdown, splash and dashboard styling                                                                                                            |
| 2026-11-26 | 9       | 416 (84%)                         | —                    | —          | not recorded              | Design B across all screens; one style sheet                                                                                                       |
| 2026-11-27 | 15      | 431 (87%)                         | —                    | —          | 50% (14 of 28)            | Retention sweeps, partner 18+ tick, readiness list                                                                                                 |
| 2026-11-28 | 26      | 457 (92%)                         | #133                 | —          | 64% (18 of 28)            | Production deployed, releases 1 to 6: sign-in, partners, push, groups, weather                                                                     |
| 2026-11-29 | 3       | 460 (93%)                         | —                    | —          | 64% (18 of 28)            | Releases 7 and 8: More tab, Partner and Advertise screens                                                                                          |
| 2026-11-30 | 8       | 468 (94%)                         | #134 to #135 (2)     | —          | not recorded              | Releases 9 and 10: sign-in timeout, splash, offline lists; UptimeRobot; staging location test steps 1 to 8                                         |
| 2026-12-01 | 3       | 471 (95%)                         | #136                 | —          | not recorded              | Group sharing agreement enforced by the server; owner handover                                                                                     |
| 2026-12-03 | 13      | 484 (98%)                         | —                    | —          | not recorded              | Live APIs, heroes, helplines, Stay fixes (all staging)                                                                                             |
| 2026-12-04 | 12      | 496 (100%)                        | #137                 | —          | 71% (20 of 28)            | Dependency fixes (0 audit findings); releases 11 and 12; Transport Guide                                                                           |
| 2026-12-05 | 17      | 514 (100%)                        | —                    | —          | 71% (20 of 28, unchanged) | Google/CMS work pulled and wired, push and write routes removed, content health on admin, map and card fixes, build line in IST, releases 13 to 15 |

**Checklist % over time (recorded):** 50% on 11-27 (14 of 28), 64% on 11-28 and 11-29 (18 of 28), 71% on 12-04 (20 of 28). Days 11-30 to 12-03 changed the counts (UptimeRobot monitors, rollback rehearsal, paid-plan decision, Telugu and Hindi review) but no figure was written down on those days; they are included in the 12-04 figure.

**A. Product build: all 12 done.** Unchanged list (content, three languages, Map, sign-in and privacy, My Group, partners and volunteers, admin dashboard, Design B, retention sweeps, install and offline app, security guards and CI, production configuration). Added since 2026-11-29: More tab, splash screen, earlier Map layout, offline public lists, group sharing agreement and owner handover, live public APIs (stays, travel, help points, culture, river), redesigned Group and Ghats heroes, motion kit. Built and tested on staging only: live group location. Not built: app-open metrics screens beyond the flag, device location on the map.

**B. Launch readiness.** Done (8): (1) required CI checks green on `main` (all five on `5d9b1ee`); (2) native review of Telugu and Hindi strings (GKM Raju, 2026-11-30; strings added after that date need review); (3) owner decisions on OQ-045, 046, 047, 026, 029; (4) paid plan decided: stay on Workers Free until required (OQ-028, 2026-11-30); (5) production D1 and migrations 0007 to 0011; (6) production Google client, domain, `SESSION_SECRET`; (7) production admin Worker with its own Access policy; (9) rollback rehearsal on staging (runbook). **Left, 2 of them partly open (8 in all):** (8) uptime probe: three UptimeRobot monitors Up, second recipient, phone app and named responder still open; (16) owner release sign-off: production is live with the owner's approval, legal sign-off 0 of 5. **Left, not started (6):** (10) verified content (ghat coordinates O7); (11) independent security test (only the agent's self-test exists, finding S1 rate limit since set by the owner); (12) accessibility audit; (13) low-end phone test (slow-network budgets checked, no phone run); (14) kill-switch and deletion drills; (15) counsel review of five legal gates (OQ-024, launch day).

**Engineering readiness and legal sign-off are separate: legal sign-off is 0 of 5 gates on record.** On 2026-12-04 the owner stated in chat that the counsel view is cleared and the native language review is done; on 2026-12-05 the owner named "Dream Team Legal Council" and 04 Dec 2026 as the date (recorded in the legal sign-off pack and OQ-024), but no document or reference has been filed and the gates covered were not named, so every gate and compliance record keeps NEEDS REVIEW (task N1). Nothing here certifies compliance.

**Critical path:** book the independent security test, accessibility audit and counsel session (longest waits); finish staging live-location steps 9 to 12 and decisions P1 to P3 before any live-location release; ghat coordinates; kill-switch and deletion drills; close the UptimeRobot gaps. See [production readiness list](docs/operations/production-readiness-list.md).

**Production:** live since 2026-11-28, now at release 15 (commit `a17cbda`, 5 Dec 2026, 8:31 PM IST, build #513, App Worker `36ec8cb5-20a8-4fe8-90ec-f1b96bf6c687`; release 12 was (commit `aa80957`, 2026-12-04, App Worker `89df9079-75bc-4254-b2f6-8c6e83d950f9`; release 11 was `c269006`, release 10 `04ee234`): app at pushkaramitra.app, admin at admin.pushkaramitra.app. On: Google sign-in, partners with phone notifications, groups (no live location), live weather. Also on since release 11: Stays and Travel lists, the Transport Guide. Off: live group location, metrics, device location, sample content, alerts, help points, culture, river. Admin Worker `b3fb40c3-11cb-4c20-94e2-614e5db17d9d`. **Staging:** redeployed by CI on every push; all five workflows passed on `5d9b1ee`, `/healthz` 200. Staging runs everything production does not (live location, stays, travel, help points, culture).

**Dependencies:** `npm audit` 0 vulnerabilities and 0 open Dependabot alerts (2026-12-04, `tar` override). Dependabot PRs #134 and #137 are open and untouched.

**Owner open items:** the tasks N1 to N14 in the next-session list below. Done since the last header: native review of te/hi strings (owner statement 2026-12-04; the newest `map.unavailable` string is not named in it), helpline 1800-425-3077 called (owner statement), OQ-028 and OQ-049 decided, Conditions kept as in production.

**Where the full old text is:** [docs/archive/PROJECT_STATUS_FULL_2026-11-27.md](docs/archive/PROJECT_STATUS_FULL_2026-11-27.md). Entries from 2026-11-26 are below; earlier ones are in the [entry archive](docs/archive/PROJECT_STATUS_ENTRIES_to_2026-11-25.md).

## ROLLBACK AND RESTORE — versions to go back to (recorded 2026-12-04 IST)

**How to go back.** Pick the row, run the command, then check `/healthz`, the home page and the screen that changed, and write the result into this file. Do not claim a rollback worked from the command alone.

- **Fast: Worker version.** `npx wrangler rollback <version> --env production` (add `--config wrangler.admin.toml` for the admin Worker). It switches traffic to that earlier Worker version within seconds. It does **not** undo database changes or Worker secrets (none of releases 9 to 12 changed the database). A version carries its own settings, so after a rollback confirm the routes you expect with `curl` (for example `/api/public/stays` is 200 from release 11 and 404 before it) instead of assuming.
- **Hide one feature without a rollback.** Stays and Travel lists: delete `FLAG_STAYS` and `FLAG_TRAVEL` in the Cloudflare dashboard (routes answer 404). Travel guide: set `staging || release` to `false` on the `VITE_TRAVEL_GUIDE` line in `vite.config.ts` and ship. Live Conditions is already staging only (`VITE_CONDITIONS_LIVE`).
- **Slow but clean: from source.** In a clean checkout run `git checkout <commit>`, then `npm ci`, `npm run check`, `npm run ship:production`. This rebuilds that release and uploads it as a new version. Or `git revert <commit>` on `main`, push, then `npm run ship:production`.
- **Phones keep the old app until it is closed and reopened** (service worker caching), so ask testers to close and reopen after any rollback.

**Production app Worker `pushkara-mitra-production`** (newest first; every row's earlier entry in this file has the full evidence):

| Release | Commit      | Worker version                                     | What it is                                                                                                                              |
| ------- | ----------- | -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| **15**  | `a17cbda`   | `36ec8cb5-20a8-4fe8-90ec-f1b96bf6c687`             | **Live now.** Compact cards and strips, group code layout (5 Dec 2026, 8:31 PM IST, #513)                                               |
| 14      | `a539b7c`   | `ad91f3b8-de68-4f03-94ad-6cbcd5f91714`             | Build line shows IST time and number (5 Dec 2026, 7:47 PM IST, #512)                                                                    |
| 13      | `39cd784`   | `bc2a98b8-44d9-473d-b1e3-fd4c09d5a78e`             | Content layer, Sheet sync, new screens, map fixes (5 Dec 2026, 7:37 PM IST, #510)                                                       |
| 12      | `aa80957`   | `89df9079-75bc-4254-b2f6-8c6e83d950f9`             | Help without prototype banner, honest map-unavailable                                                                                   |
| 11      | `c269006`   | `b1fa3687-e993-4558-b1b7-67ac649c20a7`             | Transport Guide, Stays and Travel lists, group agreement, heroes                                                                        |
| 10      | `04ee234`   | `f8a40ed1-9c88-4715-8d5c-c6b577a16c51`             | Splash, earlier Map layout, offline lists. **Last version before the new Travel, Stay lists and Group agreement; safest big step back** |
| 9       | `e997a25`   | `993c6e84-899e-4bba-a0bc-a0c5bc7aeda3`             | Sign-in timeout                                                                                                                         |
| 8       | `96fb1a7`   | `e07e2f17-40a8-4623-b979-a6b68e6fae46`             | More tab, compact tiles                                                                                                                 |
| 7       | `e8999d8`   | `1f2ac5ce-1522-4bf2-b8d2-2fb315c17a9b`             | More tab, Partner and Advertise screens                                                                                                 |
| 6       | `bcd6734`   | `b918bc59-a25e-4df1-81c0-4e41d833ed33`             | Live weather strip                                                                                                                      |
| 5       | `096223e`   | `8b11c2f0-2964-42c3-9b52-b9e6d3198758`             | Inline pen to rename a group                                                                                                            |
| 4 to 1  | see entries | `1b996357…`, `09e18272…`, `2d0bbf03…`, `a9b229e9…` | Older; full IDs in their entries below                                                                                                  |

**Production admin Worker `pushkara-mitra-admin-production`:** current `b3fb40c3-11cb-4c20-94e2-614e5db17d9d` (deployed 2026-11-28, unchanged since); previous `4c4ff251-63b8-4d64-b959-e2d6b9fc0d9e`. No admin code has changed since release 10.

**Staging app Worker `pushkara-mitra-staging`:** current `29094dc0-a5fa-4f9d-b9f9-10a947e624ad` (docs commit `02a0b75`); the one before it, `df3f8d5c-1c6c-48b9-a9f5-b5749e720d18`, is the build of `aa80957`. Staging redeploys on every push, so the usual way back is `git revert` and push; `npx wrangler rollback <version> --env staging` works until the next push.

**Database.** Production D1 `pushkara-mitra-production` has migrations 0001 to 0011. No later migration exists. Migrations only add; no down-migration is planned. Do not drop tables with data without the owner. **The rollback of every release 5 to 12 needs no database step.**

**Not yet rehearsed on production.** Only a staging rollback has been rehearsed (runbook). A production rollback has never been run; do it once, off-peak, before launch week, and record the result.

## NEXT SESSION — tasks (written 2026-12-04 IST)

**Owner inputs (nothing to build until these arrive)**

- **N1. Counsel clearance and native review. RECORDED 2026-12-05 as owner statements.** "Dream Team Legal Council", 04 Dec 2026 (gates not named, no document filed); Telugu and Hindi native review by GKM Raju, 04 Dec 2026. Filed in `docs/operations/legal-signoff-pack.md` and OQ-024; all gates stay NEEDS REVIEW. Nothing more is asked now; strings added after 04 Dec (OQ-059) still need review.
- **N2. Ghat coordinates (O7).** Fill `docs/content/ghat-coordinates-o7.md`: eight ghats are High priority (several share one pin). Say "update ghat positions from O7"; the agent updates `scripts/owner-ghats.json` and rebuilds the map archive. Biggest accuracy gap.
- **N3. Updates tab.** Decide: official feed, a few owner-approved announcements, or hide the tab. Check what production shows today (not checked).
- **N4. Official 2027 travel details (OQ-055).** APSRTC Rajamahendravaram bus station name and location; government shuttle boarding point, route, time, frequency, fare, drop-off and walking distance for the five ghats; road distances from Vijayawada, Visakhapatnam and Hyderabad; official traffic arrangements. Agent then fills `web/src/shared/data/travelGuide.ts`; a test pins the shuttle fields to empty so the change is deliberate.
- **N5. Phone check of release 11 and 12 on production:** Travel (Transport Guide), Stay, Group, Ghats, Help (no prototype banner), Map (try with signal off), Conditions (must look as before).
- **N6. OQ-052** rights to the splash pictures; **OQ-050** Advertise rates and real sponsored content; **OQ-048** push wording and cross-border disclosure.
- **N7. Conditions green strip.** The owner does not want it in production. Say what should change (remove, recolour, or keep staging only) so the live Conditions screen can be fixed and one day released; today production uses the old copy `web/src/features/conditions/LegacyScreen.tsx`.

**Engineering**

- **N8. Live group location release.** Finish staging test steps 9 to 12 (owner removes a member; permission denied; airplane mode; Growth tab counts), settle P1 to P5 in `docs/operations/live-location-release-plan.md`, record consent wording `group-1` covering live location, answer OQ-035, then release with metrics (`FLAG_METRICS`) and device location (`DEVICE_LOCATION`) as separate steps, each with the owner's go.
- **N9. Help points list.** The list is wrong; fix the data from an official source or keep `FLAG_HELP_POINTS` off. Culture (OQ-054), river (OQ-053) and alerts (OQ-051) stay off until their questions close.
- **N10. CSS budget. DONE 2026-12-05:** All CSS 25.0 to 16.9 KB gzip of 25.0 (8.1 KB headroom). The Map screen's MapLibre stylesheet is trimmed at build time (`web/build/pruneMapCss.ts`, guard `tests/guards/map-css-usage.test.ts`) and 14 dead rules were removed. Not yet checked on a phone: the map's zoom buttons, scale bar, attribution and pins (N5).
- **N11. Dependabot.** PRs #134 and #137 are open and untouched (no-PR rule); decide close or apply by a normal commit. The `tar` override is in `package.json`; re-check `npm audit` weekly.
- **N12. Prototype leftovers.** Pass (Me) shows the banner only when sign-in is off; Group and Partners show it only when their flags are off (production has them on). Pilgrim Pass, SOS dispatch, photo upload, missing persons, partner contact forms, payments and donations stay out of v1 (flags off, legal review each).
- **N13. Checks that remain from the readiness list:** independent security test (self-test exists), accessibility audit (WCAG 2.2 AA), low-end phone test, kill-switch and deletion drills, UptimeRobot second recipient, phone app and named responder, one production rollback rehearsal.
- **N15. Google freebies and CMS (OQ-057, OQ-058, OQ-059).** Decided 2026-12-05: keep the new screens; remove public push and the staff write routes (done); Sheet is the only writer. Still open: whether to attach Google billing at all (only Translation needs it, and nothing starts it now; agent recommends not yet); who owns the Google Sheet and verifies rows; counsel on the YouTube terms before `FLAG_YOUTUBE` (off). To release to production: apply migration 0012 to production D1 (`npx wrangler d1 migrations apply DB --env production --remote`), then `npm run ship:production` with every new flag off. No queue is needed any more.
- **N14. Housekeeping.** Run checks in PowerShell (Git Bash fails on import); line endings of `wrangler.toml` must stay LF (a guard test fails on CRLF); the admin Worker needs no redeploy unless `src/admin` changes.

**Start of next session:** read this file's header, run `git pull`, `npm ci`, `npm run check` in PowerShell, confirm staging and production `/healthz`, then take N1 and N5 with the owner, then N2. N15 (Google/CMS/push) needs owner decisions before any production release.

## Google freebies, CMS, videos and browser push — pulled, wired and put on staging — 2026-12-05 IST

- **Who:** a collaborator (git author "Aditya", commits `b9e3c87`, `09a4065`, `0333197`, `0eb3df5`, 2026-12-05) built it; Claude Code (agent) pulled it, fixed the failing checks, wired the missing runtime pieces and deployed it to staging at the owner's request ("commit and deploy", "record the pulled work", "what is 0012"). Independent reviewer: NONE. **Legal sign-off: none recorded (0 of 5 gates).**
- **What it is:** a content layer fed by Google services that are free inside their quotas. (1) A Google Sheet read by the Worker with a read-only service account: staff-verified notices, bus/train/flight timetables and darshan timings, cached in D1 (`cms_notice`, `cms_timetable`, `cms_darshan_timing`). (2) Build-time Telugu/Hindi machine translation through Cloud Translation, with a D1 hard stop at 400,000 characters a month (`translation_quota`) and a native-review table (`translations_override`). (3) Optional official YouTube playlist metadata (`youtube_video`, purged after 30 days). (4) Public browser push for severe NDMA SACHET alerts (`push_sub`, `push_topic_rate`, `alert_seen`) delivered through a Cloudflare Queue. (5) New screens and cards: Alerts, Credits, a client-side Panchang strip on Home, display-only operator info cards on Stay and Travel, landmark and amenity data.
- **Migration 0012 (`0012_google_freebies.sql`):** adds 12 STRICT tables and 3 indexes; it changes no existing table and stores no location, name or account data. The only personal-data table is `push_sub`: a browser push endpoint plus its two keys, a language and topics. A push endpoint identifies one browser, so it is treated as personal data for the DPDP review (see OQ-056). Applied to **staging D1 on 2026-12-05** (16 commands, success). **Not applied to production.**
- **Cloudflare resources created:** Queue `pushkara-alerts-staging` (staging). Nothing created for production; `pushkara-alerts-production` does not exist yet.
- **Wired by the agent (the pulled code was only partly connected):** `scheduled()` ran only the daily retention sweep even though three new cron schedules were added, so the Sheets, alert and YouTube jobs never ran; there was no `queue()` handler, so Cloudflare refused to bind the queue consumer (staging deploy error 11001, run on `ed70d6d`); and `withSecurityHeaders` never received the YouTube flag, so the embed would have been blocked by the content security policy. `src/index.ts` now dispatches by cron string (`30 3 * * *` retention; `*/15` Sheets notices and alert check; hourly Sheets timetables; 6-hourly YouTube), skips the Sheets jobs when `GOOGLE_SHEET_ID` or `GOOGLE_SA_JSON` is unset (so no error rows pile up in `fetch_log`), consumes push batches, and passes the YouTube flag. Tests: `tests/worker/scheduled-queue.test.ts`.
- **Also fixed:** two lint errors and four unformatted files from the pulled commits (commit `ed70d6d`).
- **Everything new is off by default:** `FLAG_PUBLIC_PUSH`, `FLAG_YOUTUBE`, `FLAG_GEMINI_SUMMARIES`, `FLAG_ALERTS` are not set in either environment, and none of `GOOGLE_SA_JSON`, `GOOGLE_SHEET_ID`, `GOOGLE_TRANSLATE_API_KEY`, `VAPID_PRIVATE`, `ADMIN_TOKEN` is set. The new screens and cards in the web build are not behind flags; whether they ship to production is the owner's call (see the review list).
- **Things that needed a look (details in OQ-056 to OQ-059):** (a) the cost-safety document states Google quota, billing and data-terms facts as "verified 2026-12-04"; the agent has not checked any of them and they stay NEEDS REVIEW. (b) Cloud Translation needs a billing account; a card on file means spend past the free allowance is charged unless Google quotas are lowered. (c) Admin write routes (`/admin/notice`, `/admin/translate`, `/admin/sync-sheets`) are said to belong to the Access-protected admin Worker but are not mounted there, and `/api/health` on the public Worker is guarded by a shared bearer token (`ADMIN_TOKEN`), not Cloudflare Access; neither is reachable until `ADMIN_TOKEN` is set. (d) Telugu and Hindi strings for the new screens are new and have no native review recorded. (e) Panchang values are computed in the browser; accuracy is covered only by the unit tests the author wrote, with no almanac reference on file. (f) A second push system now exists beside partner push (ADR 0020) with different key names (`VAPID_PUBLIC` and `VAPID_PUBLIC_KEY`); one key pair must be chosen. (g) Nothing prunes `fetch_log`, `alert_seen` or old `push_sub` rows (a failing subscription only counts up `fail_count`). (h) The Queue and the 15-minute and hourly cron schedules add daily Worker invocations on the free plan (OQ-028).
- **Checks (actual output):** `npm run check` under PowerShell on the pulled code failed at lint (2 errors); after the fixes lint, typecheck and format passed. `npx vitest run tests/worker/scheduled-queue.test.ts`: 1 file, 7 tests passed. `npm run gate` (check, build, bundle budget, routing) completed with exit 0: CSS 25.0 of 25.0 KB gzip (was 24.9, so no room left, see N10), initial JS 46.9 KB, 175 routing cases passed. The test total of that final run was not captured in the output tail; the run before the lint fix showed 1416 passed, 24 skipped. Deploy results are in the line below.
- **Not verified:** any live Google call (no secrets exist), a real push delivery, the new screens on a phone.
- **Deploy (staging only, by the agent):** source commit `2198856` (after `ed70d6d`), environment staging, 2026-12-05 about 10:37 IST. Order: migration 0012 applied to staging D1, queue `pushkara-alerts-staging` created, push to `main`. The first push (`ed70d6d`) uploaded the Worker but the queue consumer failed to bind (error 11001, no `queue()` handler), which is why the wiring commit exists. On `2198856` all five workflows succeeded, including Deploy staging; staging Worker version `e42739b5-6000-477f-9013-ae214342e90b`. Checked with `curl` equivalents after deploy: staging `/healthz` 200, `/api/public/cms/notices` 200 (empty), `/api/push/config` 404 and `/api/public/videos` 404 (flags off), `/api/health` 503 (`ADMIN_TOKEN` unset). **Production not touched:** `/healthz` 200, `/api/push/config` 404, `/api/health` 404; production D1 still lacks migration 0012 and the production queue does not exist.
- **Why production was held back:** the new screens and cards are not flagged and would show unreviewed text and panchang values (OQ-059); the push table needs a DPDP decision first (OQ-056); the Google terms notes are unchecked (OQ-057); and a production deploy needs the production queue created and the migration applied first. None of that was the owner's explicit go for these features. **Production release 13 is therefore not made.**
- **Rollback (staging):** `npx wrangler rollback 29094dc0-a5fa-4f9d-b9f9-10a947e624ad --env staging` returns to the last staging version recorded before this work (2026-12-04; not re-checked today, so confirm with `npx wrangler deployments list --env staging` first). Migration 0012 only adds tables, so no database step is needed; the new tables can stay empty.

## Content health on the admin Worker, CSS budget cut, Google terms re-read — 2026-12-05 IST

- **Who:** owner asked in chat to check Google terms and cost, finish the CMS route, and keep the new screens while cutting CSS. Claude Code (agent) did the work. Independent reviewer: NONE. **Legal sign-off: none recorded (0 of 5 gates).**
- **CMS route (OQ-058):** removed `ADMIN_TOKEN` and every staff path from the public Worker. The read-only health view (feeds, translation budget, switches, push subscription count) moved to `src/db/adminContent.ts` and is served at `/api/health` by the Access-protected admin Worker. The three write routes were **not** mounted: the guard `tests/guards/access-jwt-disabled.test.ts` (ADR 0018, ADR 0019) keeps the admin Worker read-only except for partner data, and changing that is the owner's decision. The admin Worker needs a redeploy to serve `/api/health` (staging admin: `npm run ship:admin:staging`; production admin not redeployed).
- **CSS (N10):** see N10 above. The saving came from MapLibre's own stylesheet (about 39 KB raw of logo pictures plus controls the app never creates), not from the app stylesheet, where only 14 rules (190 bytes gzip) were truly dead. The largest blocks left in the app stylesheet are splash (4.9 KB raw), marquee (2.5), countdown (2.2) and group-hero (2.2); none was touched or measured for gzip.
- **Google terms (OQ-057):** `docs/operations/GOOGLE_CLOUD_COST_SAFETY.md` rewritten with the page, date and result for each claim; two claims of the earlier file were wrong (YouTube `search` cost; Gemini free tier in the EEA, Switzerland and the UK) and one duty was missing (YouTube Terms of Service link and privacy wording).
- **Checks (actual output):** `npm run gate` under PowerShell exited 0: lint, typecheck, format, tests (the run before the final fix showed 1434 passed, 24 skipped; the final tail did not print the total), build, budget (All CSS 16.9 of 25.0 KB, initial JS 46.9 KB, map chunk 291.5 KB), 175 routing cases.
- **Not verified:** the Map screen on a device after the CSS trim; `/api/health` on a deployed admin Worker; any live Google call.

## Removed public push, Gemini and the staff write routes — 2026-12-05 IST

- **Who:** owner said "remove those which are not required" and "do what is future easy" in chat; Claude Code (agent) did the work. Independent reviewer: NONE. **Legal sign-off: none recorded (0 of 5 gates).**
- **Removed (OQ-056, OQ-058):** public browser push (`src/routes/push.ts`, `src/push/`, `src/jobs/alerts.ts`, the unused `web/src/lib/push.ts`, the queue consumer, the Queue config for staging and production); the staff write routes and the translate command-line helper (`handleCmsAdmin`, `worker/scripts/translate.ts`); the Gemini helper and `FLAG_GEMINI_SUMMARIES`; the push tables from migration 0012 (it was applied to staging only). Restored: the partner-push service worker and its guard `tests/guards/partner-push.test.ts` to their ADR 0020 form (the pulled commits had let the worker read push content and weakened the guard).
- **Kept (and why):** the Sheet sync and public CMS reads, the translation reads (reviewed Telugu and Hindi overrides come from the Sheet), the optional YouTube list (off), the NDMA alerts screen, the new screens, the content health view. Cloud Translation code stays but nothing starts it, so it cannot spend.
- **Consequence:** production no longer needs a Cloudflare Queue, so the release blocker noted in N15 is gone; migration 0012 for production is smaller (9 tables: notices, timetables, darshan, translation overrides and cache, quota, sync state, fetch log, YouTube).
- **Map controls (owner screenshot, same day):** the chip strip ("Show all, Ghats, Temples, Hospitals") and the zoom buttons were both at the same height (`top: 3.5rem`), so the "+" button sat under the chips, and the scale bar and attribution sat under the places sheet. Now: zoom buttons bottom right above the attribution and 44 px (was 29 px), scale bar and attribution lifted above the sheet, the locate button raised clear of the scale bar, the chip strip wraps to a second row instead of scrolling a chip out of sight, and gaps between chips let touches through to the map. `web/src/shared/ui/styles.css`, `web/src/features/map/LiveMap.tsx`.
- **Map check (actual):** built app served locally, headless Chrome, Telugu, 500 px wide at scale 1 and 1.4: map tiles drew, zoom +/- visible bottom right, nothing overlapping the chips, scale bar and attribution visible above the sheet. **Not checked:** a real phone, a screen narrower than 500 px (headless Chrome would not go narrower, so the chip wrap is untested), the group screen's small map with the larger zoom buttons, Hindi and English.
- **Checks (actual output):** `npm run gate` under PowerShell exited 0 after the removal and the map change: 108 test files passed, 1 skipped; 1428 tests passed, 24 skipped; All CSS 17.0 of 25.0 KB gzip, initial JS 46.9 KB, map chunk 291.5 KB; 175 routing cases passed. One earlier run failed on a service-worker test for the removed alert push; it was rewritten to the partner-nudge behaviour.
- **Deploy and cleanup (staging only, by the agent):** source commit `c77bc32` (it holds both the removal and the map fix; its message names only the map fix because the first commit command failed and the second took everything staged; history was not rewritten). The first staging deploy failed with Cloudflare error 11001 ("Queue handler is missing") because the consumer attached on 2026-12-05 was still registered. Steps taken: `npx wrangler queues consumer remove pushkara-alerts-staging pushkara-mitra-staging`, re-ran the failed deploy job (success), then `npx wrangler queues delete pushkara-alerts-staging` (deleted) and `DROP TABLE push_sub, push_topic_rate, alert_seen` on the staging D1 after checking all three were empty. After: staging `/healthz` 200, `/api/public/cms/notices` 200, `/api/push/config` 404, `/api/public/videos` 404; production `/healthz` 200 and untouched. The staging admin Worker was then deployed by the agent at the owner's "Yes": `npm run ship:admin:staging` (its gate passed first), version `b162e8a0-ed9f-4f7e-9989-05b3ab315d03`, previous version not recorded. Unauthenticated `/api/health` and `/` on the staging admin address answer 302 (Cloudflare Access sign-in). **Not verified:** the signed-in `/api/health` JSON (needs a staff login); production admin Worker not redeployed.

## Production release 15: compact cards and strips, group code layout — 5 Dec 2026, 8:31 PM IST (build #513)

- **Who:** owner reported oversized cards and strips and a small, far-right group code (screenshots), then said "deploy to prod"; the owner committed and pushed `a17cbda` themselves; Claude Code (agent) wrote the CSS and deployed. Independent reviewer: NONE. **Legal sign-off: none recorded (0 of 5 gates).**
- **Source and environment:** commit `a17cbda` (build #513 = commit count; no PR), production, 5 Dec 2026, 8:31 PM IST. App Worker `pushkara-mitra-production` version `36ec8cb5-20a8-4fe8-90ec-f1b96bf6c687`. Previous version `ad91f3b8-de68-4f03-94ad-6cbcd5f91714` (release 14). No database change; admin Worker not redeployed. Staging deployed from the same commit first (Deploy staging: success).
- **What changed (`web/src/shared/ui/styles.css` only, no colour change):** card padding 8 px above and below (was 12 px all round); Travel accordions and ghat rows shorter with smaller icons; Panchangam card without the empty band, tighter tiles, times directly under their names; Group code box reads "CODE 88HU59EC" with the code beside the label in larger type (1.5 rem) and Copy and Share on the right.
- **Checks (actual output):** `npm run gate` before the push: 108 test files passed, 1 skipped; 1428 tests passed, 24 skipped; All CSS 17.1 of 25.0 KB gzip; 175 routing cases passed. `npm run ship:production` ran the gate again and deployed (exit 0). After deploy: `/healthz` 200, home 200; schedules `30 3 * * *` and `*/15 * * * *`. Layout checked in headless Chrome at 500 px on the Travel screen, the code box and the Panchangam markup rendered with the real stylesheet.
- **Not verified:** the real Group screen and all changed cards on a phone (Group needs a sign-in); widths under 500 px.
- **Rollback:** `npx wrangler rollback ad91f3b8-de68-4f03-94ad-6cbcd5f91714 --env production`.

## Production release 14: build line with IST time and number — 5 Dec 2026, 7:47 PM IST (build #512)

- **Who:** owner asked that every update show build code, time and date in IST (12-hour) and the PR or relevant number; Claude Code (agent) built and deployed. Independent reviewer: NONE. **Legal sign-off: none recorded.**
- **Source and environment:** commit `a539b7c` (includes `54079d2`), production, 5 Dec 2026, 7:47 PM IST, build #512. Version `ad91f3b8-de68-4f03-94ad-6cbcd5f91714`; previous `bc2a98b8-44d9-473d-b1e3-fd4c09d5a78e` (release 13).
- **What changed:** the "Build" line on the About and Pass screens reads `commit · date, time PM IST · #number`; the number is the PR number if the commit message has `(#N)`, else the commit count. The gate passed before upload; the deploy printed both schedules. After deploy health was not separately recorded for this release (release 15 checked it next).
- **Rollback:** `npx wrangler rollback bc2a98b8-44d9-473d-b1e3-fd4c09d5a78e --env production`.

## Production release 13: content layer, Sheet sync, new screens, map fixes — 5 Dec 2026, 7:37 PM IST (build #510)

- **Who:** owner said "commit and push as quick as possible and deploy on prod too" in chat; Claude Code (agent) deployed. Independent reviewer: NONE. **Legal sign-off: none recorded (0 of 5 gates).**
- **Source and environment:** commit `39cd784` (build number #510 = commit count; no PR, owner works on `main`), production, 5 Dec 2026, 7:37 PM IST. App Worker `pushkara-mitra-production` version `bc2a98b8-44d9-473d-b1e3-fd4c09d5a78e`. Previous version `89df9079-75bc-4254-b2f6-8c6e83d950f9` (release 12). Migration 0012 applied to production D1 first (13 commands, success). Admin Worker not redeployed.
- **What went live:** Google Sheet content layer (notices, timetables, darshan; written only by the scheduled sync, which does nothing until the Sheet secrets are set), the new Alerts, Credits, Panchang strip and operator-card screens (OQ-059: panchang and new te/hi text not reviewed), map fixes (zoom bottom right, places sheet no longer covers the map, trimmed MapLibre CSS), partner-push guard restored.
- **Two deploy problems and fixes:** the first production upload (before the commit above) had its cron update refused by Cloudflare (error 10072, Workers Free allows 5 cron schedules per account; staging and production asked for 8). Fixed in commit `39cd784`: each environment now has 2 schedules (daily sweep, one every-15-minutes job that also does timetables on the hour and YouTube every sixth hour). Staging was redeployed first to free its schedules, then production succeeded with `30 3 * * *` and `*/15 * * * *`.
- **Checks (actual output):** `npm run ship:production` ran the full gate before upload (exit 0 on the second and third runs). After deploy: `/healthz` 200, `/` 200, `/api/public/cms/notices` 200, `/api/push/config` 404, `/api/health` 404 (served only by the admin Worker).
- **Not verified:** the new screens and the map on a phone in production; the 15-minute job on production (no Sheet secrets set, so it runs and does nothing); whether the daily retention sweep fired after the schedule change (next run 03:30 UTC, 9:00 AM IST on 6 Dec 2026, check it).
- **Rollback:** `npx wrangler rollback 89df9079-75bc-4254-b2f6-8c6e83d950f9 --env production` (code only; migration 0012 only adds empty tables, nothing to undo).
- **Footer format from now on:** the app's "Build" line shows commit, build time in IST (12-hour) and the PR or commit-count number; every status entry carries the same (commit `54079d2` adds it; it is live on staging, not yet on production).

## Production release 12: Help without prototype banner, honest map-unavailable state — 2026-12-04 IST

- **Who:** owner said "1 & 2 push and deploy" in chat after the prototype list; Claude Code (agent) built, pushed and deployed. Independent reviewer: NONE. **Legal sign-off: none recorded (0 of 5 gates).**
- **Source and environment:** commit `aa80957`, production. App Worker `pushkara-mitra-production` version `89df9079-75bc-4254-b2f6-8c6e83d950f9`. Previous version `b1fa3687-e993-4558-b1b7-67ac649c20a7` (release 11). No database change; admin Worker not redeployed.
- **What changed:** the Help tab no longer shows the "Prototype · no data is sent" banner, the disabled "SOS (prototype · inactive)" button or its "does not work" note; it keeps the confirmed one-tap calls, helpline list, group link and help points, and still says the app dispatches no one. The Map fallback no longer shows the banner or the sample schematic: while loading it shows a spinner, and when the map cannot load it says so with a Try again button. Strings `help.sos.*`, `map.schematic`, `map.alt` removed; `map.unavailable` added in te, en, hi (new strings; owner native review not recorded for this one).
- **Checks (actual output):** `npm run gate` under PowerShell before commit (1367 passed, 24 skipped; CSS 24.9 of 25.0 KB; 175 routing cases), then `npm run ship:production`. After deploy: `/healthz` 200, home 200, stays 200, travel 200, weather 200, help-points, culture, river and alerts 404, `/api/v1/partners/me` without session 401, geolocation still denied; served build `aa80957`, `VITE_CONDITIONS_LIVE` empty; the served Help chunk has no `sos__button` and no inactive-SOS text. On the commit, all five workflows succeeded.
- **Not verified:** the Help and Map screens on a phone in production; the map failure path was tested only by rendering the component, not by blocking the network.
- **Rollback:** `npx wrangler rollback b1fa3687-e993-4558-b1b7-67ac649c20a7 --env production`.

## Production release 11: Transport Guide, Stays and Travel lists, group agreement, heroes, helplines — 2026-12-04 IST

- **Who:** owner said "deploy other jobs to production from staging", keep Conditions as in production, and confirmed in chat that native language review is done and the counsel view is cleared (owner statements; no document recorded here, legal gates stay NEEDS REVIEW until evidence is filed). Owner chose "Stays and Travel lists on" and "I have called it, it works" (helpline 1800-425-3077, owner statement). Claude Code (agent) deployed. Independent reviewer: NONE. **Legal sign-off: none recorded (0 of 5 gates).**
- **Source and environment:** commit `c269006`, production. App Worker `pushkara-mitra-production` version `b1fa3687-e993-4558-b1b7-67ac649c20a7`. Previous version `f8a40ed1-9c88-4715-8d5c-c6b577a16c51` (release 10). Admin Worker not redeployed (no admin code change). No database migration.
- **What changed (all since release 10):** new Transport Guide on the Travel tab; Stays and Travel live lists on (`FLAG_STAYS`, `FLAG_TRAVEL`); group sharing agreement and owner handover (server side); redesigned Group and Ghats heroes; helplines from the district page (`helplines-2`); officials' lodging removed from Stay; motion kit and other web changes.
- **Kept as in production:** the Conditions tab. The live Conditions screen (green wave strips, gauges, alert banner) is staging only, behind `VITE_CONDITIONS_LIVE`; production uses the copy of the release 10 screen in `web/src/features/conditions/LegacyScreen.tsx`.
- **Still off in production:** live group location, metrics, device location, Help points (list still wrong), culture summaries, river, alerts, sample content.
- **Checks (actual output):** `npm run gate` under PowerShell before commit (1366 passed, 24 skipped; CSS 24.9 of 25.0 KB; 175 routing cases), then `npm run ship:production` (gate repeated, deploy succeeded). After deploy: `/healthz` 200, home 200, `/api/public/stays` 200, `/api/public/travel` 200, weather 200, help-points 404, culture 404, river 404, alerts 404, `/api/v1/partners/me` without session 401, geolocation still denied in Permissions-Policy; served build `c269006`, `VITE_CONDITIONS_LIVE` empty, `VITE_TRAVEL_GUIDE` enabled, Travel guide code present in the served chunk.
- **Not verified:** the new screens on a phone in production; whether shuttle, bus and road details exist officially (shown as Awaiting Official Announcement, OQ-055).
- **Rollback:** `npx wrangler rollback f8a40ed1-9c88-4715-8d5c-c6b577a16c51 --env production` (restores release 10 completely). To hide only the new Travel screen: set `staging || release` to `false` on the `VITE_TRAVEL_GUIDE` line in `vite.config.ts` and ship again. To switch the lists off without a deploy: remove `FLAG_STAYS` and `FLAG_TRAVEL` in the Cloudflare dashboard vars (then 404).

## Transport Guide upgrade of the Travel guide (staging) — 2026-12-04 IST

- **Who:** owner pasted the upgrade brief in chat; Claude Code (agent). Independent reviewer: NONE. **Legal sign-off: none (0 of 5 gates).**
- **Branch and PR:** the brief asked for a branch and a PR; `CLAUDE.md` forbids both, so the work is a commit on `main`. The brief said not to deploy; the owner then asked in chat to commit to staging, so it was pushed (`2858677`). **Production not changed.**
- **After deploy:** all five workflows succeeded; staging `/healthz` 200; the served build ID is `2858677 staging`, `VITE_TRAVEL_GUIDE` is `enabled` and the Travel chunk contains the shuttle cards.
- **What changed:** "Transport Guide" hero; How to reach in four accordions with route rows (RJY, GVN, bus, RJA, Vijayawada airport, road) each with sources and read dates; a Government shuttle section with five ghat cards (Pushkar Ghat, Kotilingala Revu, Gowthami Ghat, Saraswati Ghat, Tummalapalli Vari Revu) showing every shuttle field as "Awaiting Official Announcement"; a not-confirmed travel advisory; a new car icon. No location is read, stored or logged. No new CSS or dependency.
- **Not found and not invented:** bus station name, bus routes from Kakinada and Eluru, trains from Visakhapatnam, road distances, shuttle details, any fare or journey-time badge (OQ-055). Incredible India facts were read through a page summary.
- **Checks (actual output):** `npm run gate` under PowerShell: 1365 passed, 24 skipped; CSS 24.9 of 25.0 KB; 175 routing cases passed.
- **Not verified:** the screen on a phone or in a browser; native review of the new te/hi strings. Rollback is unchanged: set `staging` to `false` on the `VITE_TRAVEL_GUIDE` line in `vite.config.ts`.

## Staging: new Travel guide behind a switch — 2026-12-04 IST

- **Who:** owner asked in chat (layout reference: screenshots of another app, used for structure only; no content or images copied); Claude Code (agent) built and pushed. Independent reviewer: NONE. **Legal sign-off: none (0 of 5 gates).**
- **What changed:** new Travel screen (photo hero, one accordion each for train, bus, flight and road; each holds a sourced fact, live OpenStreetMap stops for that mode and the operator's booking link). Facts come from the East Godavari district How to Reach page (footer: last updated 28.05.2019; retrieved 2026-12-04): airport at Madhurapudi about 15 km from Rajamahendravaram and its connections, the Howrah–Chennai line, the national highway, Kakinada 65 km. No fares or timetables are shown. Telugu and Hindi strings are new and need native review. OQ-055 records what was not found in an authentic source (bus complex details, local transport, Pushkaralu traffic and shuttle arrangements).
- **Rollback to the previous Travel screen (one step):** in `vite.config.ts` change the word `staging` to `false` on the `VITE_TRAVEL_GUIDE` line, then push; staging redeploys with the old screen. The old screen is `LegacyTravelScreen` in `web/src/features/travel/Screen.tsx`, unchanged. `git revert` of this commit also works. **Production is not changed** and builds without the switch, so it keeps the old screen.
- **Checks (actual output):** `npm run gate` under PowerShell: 1364 passed, 24 skipped; CSS 24.9 of 25.0 KB (tight); 175 routing cases passed.
- **After deploy (commit `0bdcd6b`, run all five workflows succeeded):** staging `/healthz` 200; the served staging build has `VITE_TRAVEL_GUIDE` `enabled` and the Travel chunk contains the new screen; the hero photo returns 200; production `/healthz` 200 and its script files do not contain the new screen.
- **Not verified:** the screen on a phone; whether the district page's facts are still current; native review of te/hi strings; the district site's copyright policy (counsel).

## Dev-dependency security fix — 2026-12-04 IST

- **Who:** owner asked for status and to finish the day; Claude Code (agent) ran `npm audit fix`. Independent reviewer: NONE. **Legal sign-off: none (0 of 5 gates).**
- **What changed:** `package-lock.json` only (wrangler, miniflare, ws and tar bumped within range; some new transitive packages). No source change. Production not changed.
- **Audit:** 8 vulnerabilities (1 critical, 6 high, 1 moderate) before; 0 after. `npm audit fix` cleared all but `tar` (patched only in 8.0.2+, reached through `license-checker-rseidelsohn`, a dev tool not shipped in the Worker). An `overrides` entry `tar: ^8.0.2` in `package.json` now resolves it to 8.1.2. Dependabot's own `tar` job fails because `tar` is a sub-dependency and the config allows direct updates only; the override makes that job unnecessary.
- **Checks (actual output):** `npm ci`, then `npm run check` under PowerShell (1354 passed, 24 skipped; format clean; the override run also passed `npm run check`, `licence-check` and `sbom`). After push: all five workflows succeeded on `07fac7b`, staging `/healthz` 200. Under Git Bash the same suite fails on import (`reading 'config'`), also on clean `main`; run checks in PowerShell.
- **Not done:** production not redeployed (lockfile affects dev tooling only); Dependabot PRs #134 and #137 are open and left untouched (no-PR rule).

## Staging: off-switches for help points and culture — 2026-12-03 IST

- **Who:** owner chose "Commit and push" in chat; Claude Code (agent) pushed. Independent reviewer: NONE. **Legal sign-off: none (0 of 5 gates).**
- **Source and environment:** commit `d8fabad`, staging (run 47158727221). App Worker version `1e355ba5-a101-438f-a9ec-43c16c36a7e7`, previous `50d03500-233b-4c4d-9efc-2fb13c0b9a46`. **Production not changed.**
- **What changed:** `/api/public/help-points` and `/api/public/culture` are off unless `FLAG_HELP_POINTS` / `FLAG_CULTURE` are `enabled` (on for staging only, OQ-054).
- **Checks (actual output):** `npm run gate` (1354 passed, 24 skipped; 175 routing cases). All five workflows succeeded; `/healthz`, stays, travel, help-points and culture 200 on staging.
- **Before a production release:** call 1800-425-3077, phone check of Home, Emergency, Group, Ghats, Stay and Travel, and the owner approval. The help points list is still wrong and stays off.
- **Rollback:** `npx wrangler rollback 50d03500-233b-4c4d-9efc-2fb13c0b9a46 --env staging` (not rehearsed).

## Staging: helplines from the district page — 2026-12-03 IST

- **Who:** owner chose "Yes, record and push" in chat; Claude Code (agent) pushed. Independent reviewer: NONE. **Legal sign-off: none (0 of 5 gates).**
- **Source and environment:** commits `e57ec60`, `97ab8c9`, staging (run 47154667957). App Worker version `c80d47dd-5186-4a38-98f8-95058dddf304`, previous `ddc2c530-1552-483a-9d53-3764691f8b3f`. **Production not changed** (still serves `helplines-1`).
- **What changed:** 100, 101 and 108 cite the East Godavari district Helpline page; 1800-425-3077 added as the Rajamahendravaram control room; 1100 not added.
- **Checks (actual output):** `npm run gate` (1352 passed, 24 skipped; 175 routing cases); one earlier run failed on a 15 s timeout in `pr-checklist.test.ts` and passed on rerun. All five workflows succeeded; `/healthz` 200; staging serves `helplines-2`.
- **Not verified:** no number was called; the district copyright policy position needs counsel.
- **Rollback:** `npx wrangler rollback ddc2c530-1552-483a-9d53-3764691f8b3f --env staging` (not rehearsed).

## Staging: Stay and Travel list fixes and off-switches — 2026-12-03 IST

- **Who:** owner chose "Commit and push" in chat; Claude Code (agent) pushed. Independent reviewer: NONE. **Legal sign-off: none (0 of 5 gates).**
- **Source and environment:** commit `213ea3c`, staging, by the `Deploy staging` workflow (run 47072029067). App Worker version `d5a0e2d4-9ced-463c-8ae8-7f98a85e6b0a`, previous `5537ac09-12d4-4d4b-9b13-a19afb4222cc`. Admin Worker version `1fb03aee-fb98-420f-9ef3-1de2e18984b1`, previous `7686931e-c766-4189-8003-b94629a6614d`. **Production not changed.**
- **What changed:** officials' guest and rest houses are no longer listed; guest houses have their own kind; `FLAG_STAYS` and `FLAG_TRAVEL` off-switches (on for staging only, OQ-054).
- **Checks (actual output):** `npm run gate` before commit (1347 passed, 24 skipped; 175 routing cases). On the commit, `Deploy staging`, `CI`, `Security`, `Supply chain` and `Scorecard` succeeded. After deploy: `/healthz` 200, stays 200 with 10 entries (17 before), travel 200 with 19; production stays and travel 404.
- **Not verified:** the staging screens, whether each listed place takes pilgrims, a phone, native review of the new te/hi label.
- **Noted:** GitHub reported 5 Dependabot alerts on `main` (4 high, 1 moderate) at push time; not examined.
- **Rollback:** `npx wrangler rollback 5537ac09-12d4-4d4b-9b13-a19afb4222cc --env staging` (not rehearsed).

## Staging: group sharing agreement and owner handover — 2026-12-01 IST

- **Who:** owner chose "Push to main" in chat; Claude Code (agent) pushed. Independent reviewer: NONE. **Legal sign-off: none (0 of 5 gates).**
- **Source and environment:** commit `2f96d7f`, staging, by the `Deploy staging` workflow (run 46511694569), finished about 02:30 IST. App Worker version `a6aa38c1-6f30-40b8-b500-b682d7a1f0c1`, previous `3d1ecab2-3615-4fb9-9657-3098dde985a6`. Admin Worker version `b78ffba8-45ee-428e-90c9-e24c3ed095f6`, previous `e7f72d8e-d0ac-4296-902c-71a7ee79c5e9`. No database migration. **Production not changed.**
- **What changed:** the live room accepts a position only with a recorded `group-1` agreement; a withdraw button; the member who joined first becomes Group Owner when the owner leaves or deletes the account (ADR 0017 amendment).
- **Checks (actual output):** `npm run check` before commit (1251 passed, 24 skipped; format clean). On the commit, the `Deploy staging`, `CI`, `Security`, `Supply chain` and `Scorecard` runs all succeeded. After deploy: app `/healthz` 200 `{"status":"ok"}`, home 200, new English withdraw text served. Admin Worker URL not requested.
- **Not verified:** two real phones, real position sharing, native review of the new Telugu and Hindi strings (OQ-047).
- **Rollback:** `npx wrangler rollback 3d1ecab2-3615-4fb9-9657-3098dde985a6 --env staging` (not rehearsed). Group owners already promoted stay promoted.

## Production release 10: splash screen, Map layout, offline public lists — 2026-11-30 IST

- **Who:** owner said "deploy to production" in chat; Claude Code (agent) deployed. Independent reviewer: NONE. **Legal sign-off: none (0 of 5 gates).**
- **Source and environment:** commit `04ee234`, production. App Worker `pushkara-mitra-production` version `f8a40ed1-9c88-4715-8d5c-c6b577a16c51`. Previous version `993c6e84-899e-4bba-a0bc-a0c5bc7aeda3`. No database change; admin Worker not redeployed.
- **What changed:** new launch splash, earlier Map layout, offline copy of public lists, long-term asset caching, weather/news in-memory fallback, map archive `ETag`. The alerts route ships switched off.
- **Checks (actual output):** `npm ci` (0 vulnerabilities), `npm run check` (1244 passed, 24 skipped; format clean), `npm run build:web`, then `npm run ship:production` (gate: 1244 passed, 24 skipped; 175 routing cases). After deploy: `/healthz` 200 `{"status":"ok"}`, home 200, both splash pictures 200 and identical to the repository files, weather 200, news 200, alerts 404, `/api/v1/partners/me` without session 401, geolocation still denied in Permissions-Policy, `/assets/` script sent as immutable.
- **Open at release:** OQ-052 (rights to the splash pictures) was raised twice and not answered; the release went ahead on the owner's instruction. The owner confirmed the splash on an Android phone on staging; the Map and offline lists were not confirmed on a phone.
- **Owner phone check (after release):** the owner reported that the splash logo and bridge both show on an Android phone on production (owner report, not independently checked).
- **Not verified:** the Map and offline lists were not checked on a phone. The agent's built-in browser captures (pane hidden) did not show the splash logo, on production and also on a repeat of staging; the page reported the logo loaded and visible.
- **Seen, not changed:** the browser blocked a Cloudflare Web Analytics script (`static.cloudflareinsights.com`) on pushkaramitra.app under the Content Security Policy.
- **Rollback:** `npx wrangler rollback 993c6e84-899e-4bba-a0bc-a0c5bc7aeda3 --env production`.

## Earlier map design, source caching, SACHET route and records cleanup (not deployed) — 2026-11-30 IST

- **Who:** user chose "Aditya's 26 Nov design" and "Build those too" in chat; Claude Code (agent). Independent reviewer: NONE. **Legal sign-off: none.**
- **Map:** full-width map, one row of category chips (now swipes sideways when labels are long) and the glass places sheet floating over the map, as on 2026-11-26. Member pins kept; notes stay at the bottom; other cards unchanged.
- **Sources:** weather sends `If-Modified-Since` and honours `Expires`; weather and news keep the last answer in the Worker's memory and cover a short outage; the map archive carries an `ETag` and answers `304`.
- **Alerts:** `/api/public/alerts` (NDMA SACHET, Andhra Pradesh, last six hours) is off (`FLAG_ALERTS` unset) and has no screen (OQ-051).
- **Records:** older entries moved to the archive; OQ-004 wording, the PR convention and the readiness migration numbers corrected.
- **Also in this folder:** another session was adding a splash screen (`web/public/splash/`, `Splash.tsx`, strings). This entry does not cover or review it.
- **Not verified:** nothing tried on a phone or staging; the Map was compared in the built-in browser only. Not committed, not deployed.

## Offline copy of public lists and long-term asset caching (not deployed) — 2026-11-29 14:30:00 IST

- **Who:** user said "Yes, build both" in chat; Claude Code (agent). Independent reviewer: NONE. **Legal sign-off: none.**
- **Done:** service worker saves the helpline, ghat and help-point lists (ADR 0003 amendment); saved copies show as possibly out of date, without crowd levels. Versioned files under `/assets/` are sent as immutable (`src/index.ts`).
- **Checks (actual output):** `npm run gate` passed: build within budgets, 175 routing cases; `npx vitest run`: 1216 passed, 24 skipped. Local `wrangler dev` in the built-in browser: after stopping the server, Help showed 12 helplines and Ghats showed its cards, both with the out-of-date notice.
- **Not verified:** not tried on a phone or on staging; help points are not published, so that section still shows an error offline.
- **State:** not committed, not deployed. Pushing to `main` redeploys staging.
- **Rollback:** `git revert` the commit. Browsers keep immutable files for a year, which is safe because a changed file gets a new name.

## Progress review and public API shortlist (documents only) — 2026-11-29 14:10:00 IST

- **Who:** user asked in chat for improvement suggestions and public APIs for maps, news, travel and weather; Claude Code (agent). Independent reviewer: NONE. **Legal sign-off: none.**
- **Done:** [improvements review](docs/proposals/IMPROVEMENTS_2026-11-29.md), [API shortlist](docs/research/PUBLIC_APIS.md), OQ-051. No code, deploy or setting changed; not committed.
- **Checks (actual output):** `npm run gate` at `4c59885`: 1204 passed, 24 skipped; budgets within; 175 routing cases passed. Read-only requests to production and to the feeds named in the shortlist.
- **Main risks found:** free-plan request limit against event traffic (OQ-028); helplines and ghat list not available offline (from code, not tried on a phone).
- **Next (owner):** read both documents and choose what to build.

## End of day 2026-11-30 — staging location test partly done, rate limit set

- **Who:** owner ran the tests and set up Cloudflare; Claude Code (agent) recorded. Independent reviewer: NONE. **Legal sign-off: none (0 of 5).**
- **Staging live-location test** ([plan](docs/operations/live-location-release-plan.md)): steps 1 to 7 passed (group create and join, consent, sharing on and off, pins on Map and Group, pin moves, sharing off hides the pin, a closed screen drops the position). Step 8 passed: a second group never saw the first group's pins or names, and the reverse (owner report, not independently checked). **Left for 2026-12-01:** step 9 (owner removes a member; the removed member must be disconnected and refused on rejoining), 10 (location permission denied), 11 (airplane mode), 12 (Growth tab counts). Production is unchanged and live location stays off.
- **Rate limit:** owner added the Cloudflare rate-limiting rule on `/api/` (security finding S1); the exact numbers were not reported and the rule was not tested by the agent.
- **UptimeRobot:** three monitors Up; second recipient, phone app and named responder still open.
- **Production:** release 9 (sign-in timeout) is the newest; version `993c6e84-899e-4bba-a0bc-a0c5bc7aeda3`.
- **Waiting on the owner:** staging test steps 9 to 12; counsel questionnaire answers (OQ-024); independent security test; Cloudflare usage notification; ghat coordinates (O7) and the official dates source (OQ-004).
- **Before live location can go to production:** staging test finished; decisions P1 to P3 in the release plan (counsel view on minors, consent wording version, privacy notice); owner's explicit go.

## Production release 9: sign-in timeout — 2026-11-30 IST

- **Who:** owner said "Yes" in chat; Claude Code (agent) deployed. Independent reviewer: NONE. **Legal sign-off: none.**
- **Source and environment:** commit `e997a25` (code change in `699eedc`), production. App Worker `pushkara-mitra-production` version `993c6e84-899e-4bba-a0bc-a0c5bc7aeda3`. No database change; admin Worker not redeployed. Previous version `e07e2f17-40a8-4623-b979-a6b68e6fae46`.
- **What changed:** the four Google sign-in calls fail after 10 seconds instead of hanging on a stalled network.
- **Checks (actual output):** `npm run ship:production` gate passed before upload. After deploy: `/healthz` 200 `{"status":"ok"}`, home 200, `/api/v1/partners/me` without session 401, weather 200, geolocation still denied in Permissions-Policy.
- **Rollback:** `npx wrangler rollback e07e2f17-40a8-4623-b979-a6b68e6fae46 --env production`.
- **Not verified:** a real sign-in on a slow connection was not run.

## UptimeRobot set up — 2026-11-30 IST

- **Who:** owner created the account and monitors following the guide; Claude Code (agent) recorded it. Independent reviewer: NONE.
- **Done:** three monitors, all Up at last owner screenshot: keyword `ok` on pushkaramitra.app/healthz, HTTP on pushkaramitra.app/, keyword `humidity` on /api/public/weather (alert when the keyword does not exist), 5-minute interval, email alert. An early mis-set dropdown raised two false Down alerts, which proved the email path; fixed by the owner.
- **Still open:** second alert recipient and the phone app; Cloudflare usage notification and the one free rate-limit rule (security finding S1), not yet reported as done; error-rate alert and a named responder.

## Live-location plan, UptimeRobot guide, counsel questionnaire, security self-test — 2026-11-30 IST (later)

- **Who:** owner asked in chat; Claude Code (agent). Independent reviewer: NONE. **Legal sign-off: none (0 of 5).**
- **Live location:** staging already has every location flag on; production is unchanged. [Release plan](docs/operations/live-location-release-plan.md): staging test for the owner, blocking decisions P1 to P5, exact production change list, rollback. Not deployed.
- **UptimeRobot:** [guide](docs/operations/uptime-monitoring-guide.md). Not yet set up by the owner; runbook rows stay TBD.
- **Counsel:** [questionnaire](docs/legal/counsel-questionnaire.md), 26 questions by gate plus facts for counsel. No answers yet.
- **Security self-test (agent, not independent):** [report](docs/operations/security-test-2026-11-30.md). `npm audit` 0 production vulnerabilities; headers, unauthenticated routes, forged cookie, forged Access header, CORS, methods all as expected. Finding S1: no rate limit seen on sign-in (low). The independent test (M5) is still NOT STARTED; the report holds a ZAP command, a code-review prompt and a tester brief.

## Owner decisions, rollback rehearsal, sign-in timeouts, legal sign-off pack — 2026-11-30 IST

- **Who:** owner answered the open-items list in chat; Claude Code (agent) did the work. Independent reviewer: NONE. **Legal sign-off: none (0 of 5 gates)**; this entry certifies no compliance.
- **Owner decisions recorded:** phone check of groups, Partner and Volunteers tiles on production: working. Telugu and Hindi strings reviewed by GKM Raju 2026-11-30. OQ-028: stay on Workers Free until a paid plan is required. OQ-049: weather credit accepted. OQ-050: Advertise says rates are very nominal, contact by email or WhatsApp. Owner wants live group location and metrics switched on: **not done**, it needs its own release, the consent wording `group-1` to cover live location and OQ-035 answered first.
- **Rollback rehearsal (staging):** done, evidence in the runbook. Kill-switch (secret deletion) and deletion drills not run.
- **Slow-network audit:** budgets within (first visit 141.9 of 300 KB; initial JS and CSS 50.1 of 125 KB). Service worker and all data calls already time out and fall back; the four sign-in calls had no timeout and now have 10 s (`web/src/shared/auth/google.ts`). Not yet released to production.
- **Legal:** [legal-signoff-pack](docs/operations/legal-signoff-pack.md) lists the evidence each gate needs.
- **Check:** `npm run check` in PowerShell: 1,224 passed, 24 skipped; lint, typecheck, format clean.

## Production releases 7 and 8: More tab, Partner and Advertise screens, top banner, compact tiles — 2026-11-29 IST

- **Who:** owner asked for the change in chat, agreed the plan (account via header avatar, banner never on SOS, Volunteers on More and Home, email first) and approved each production release in chat; Claude Code (agent) built and deployed. Independent reviewer: NONE. **Legal sign-off: none**; counsel review (OQ-024) still open.
- **Source and environment:** release 7 = commit `e8999d8`, app Worker `pushkara-mitra-production` version `1f2ac5ce-1522-4bf2-b8d2-2fb315c17a9b`. Release 8 = commit `96fb1a7` (compact More tiles), version `e07e2f17-40a8-4623-b979-a6b68e6fae46`. Staging got both first (`8103b7d5-4d40-4354-bf0b-3fdc804d2fef`, `2eb7ec1f-aff8-4323-be14-4445f4270114`). No database change; admin Worker not redeployed.
- **What changed:** the Me tab became a "More" tab opening a bottom sheet of icon tiles (About / Contact, Advertise, Partner, Volunteers, Privacy, Share App). Sign-in and Account stay on the header avatar. Contact us moved from Me to the new About page. Volunteers (route `/partners`) is volunteers only; Partner (`/partner`) is a new screen on the same staff-approval flow with the partner kind fixed. Advertise (`/advertise`) describes the Home strip and a top banner; the enquiry is an email the person sends (mail link only, no price shown). A labelled sponsored banner sits at the top of inner pages, never on SOS/Help and not on Home. Share App uses the phone share sheet, else WhatsApp's public share link. Repo guards extended for the two links only.
- **Visible in production:** More tab, About, Advertise, Share App, Privacy. The top banner holds sample adverts only, so production shows none (OQ-044). Partner and Volunteers tiles show only where the web build's partners flag is on; this was not checked for the production build.
- **Checks (actual output):** `npm run check` exit 0, 1,224 tests passed, 24 skipped (run in PowerShell; the same command in the Bash tool failed every test file with an internal runner error, even on a clean tree, cause not found). `npm run ship:production` gate passed before upload; `/healthz` 200 and home page 200 on pushkaramitra.app after each release.
- **Rollback:** roll the Worker back to the previous version in the Cloudflare dashboard (`1f2ac5ce-...` for release 8, `b918bc59-a25e-4df1-81c0-4e41d833ed33` for release 7), or `npx wrangler rollback --env production`.
- **Not verified:** no device check by the agent; the owner saw release 7 working on a phone and asked for the smaller tiles (release 8). Telugu and Hindi text for the new labels is the agent's draft and needs native review. The new screens' sign-in and apply paths were not run against production.

## Production release 6: live weather strip on — 2026-11-28 IST

- **Who:** owner said "enable weather on production" in chat after reading MET Norway's terms of service and choosing the contact; Claude Code (agent) deployed and set the values. Independent reviewer: NONE. **Legal sign-off: none**; counsel review (OQ-024) is still open and OQ-049 (credit wording, te/hi strings, counsel view on the cross-border request) stays open.
- **Source and environment:** commit `bcd6734` on `main`, production. App Worker `pushkara-mitra-production` version `b918bc59-a25e-4df1-81c0-4e41d833ed33`. No database change; admin Worker not redeployed.
- **What changed:** the Home weather strip reads `/api/public/weather`, which the Worker fills from MET Norway Locationforecast 2.0 (CC BY 4.0) for one fixed city-centre point, cached 3 hours at the edge. Switched on by `FLAG_WEATHER=enabled` and `WEATHER_USER_AGENT` (a domain plus the team contact), both set as secrets. Credit link shown at the bottom of Home. Also in this deploy: `.gitleaksignore` entry for the production Access AUD tag (identifier, owner approved), which turned the Security check green again after about 12 red runs.
- **Checks (actual output):** `npm run ship:production` gate passed before upload. Live: `/api/public/weather` returned 200 with real data (23 degrees C, clear, 70% humidity, wind 10 km/h); `/healthz` 200; home page 200. CI on `bcd6734`: Scorecard, Supply chain, Deploy staging, CI and Security all success.
- **Rollback:** delete the `FLAG_WEATHER` secret on production to switch the strip back to "unavailable" without a deploy; or `npx wrangler rollback --env production`.
- **Not verified:** the strip was not viewed on a device by the agent.

## Production release 5: inline pen to rename a group — 2026-11-28 IST

- **Who:** owner said "deploy" in chat; Claude Code (agent) deployed. Independent reviewer: NONE. **Legal sign-off: none**; counsel review (OQ-024) and the group notice are still open.
- **Source and environment:** commit `096223e` on `main`, production. App Worker `pushkara-mitra-production` version `8b11c2f0-2964-42c3-9b52-b9e6d3198758`. No database change; admin Worker not redeployed.
- **What changed:** the owner renames a group with a small pen next to the name and an in-place field with tick and cross (front end only; the rename route was released in release 4).
- **Checks (actual output):** `npm run ship:production` gate passed (1192 passed, 24 skipped; CSS 23.2 of 25 KB; 175 routing cases). After deploy `/healthz` 200 `{"status":"ok"}`, home page 200.
- **Rollback:** `npx wrangler rollback --env production`.
- **Not verified:** not viewed on a device by the agent.

## Production release 4: unique group names, account-switch and map fixes — 2026-11-28 IST

- **Who:** owner said "deploy" in chat; Claude Code (agent) applied the migration and deployed. Independent reviewer: NONE. **Legal sign-off: none**; counsel review (OQ-024) and the group notice are still open. Engineering readiness only.
- **Source and environment:** commit `ee734e1` on `main`, production. App Worker `pushkara-mitra-production` version `1b996357-21d9-4ae9-9ef5-f3e34eecadff`. The admin Worker was not redeployed.
- **Database:** migration `0011_group_name_unique` applied to production D1 first (unique index on the lower-cased name of active groups; no personal data); the index is present.
- **What changed:** a group name is required and unique among active groups (case-insensitive); the owner can rename (`POST /api/v1/groups/{id}/rename`). One phone notifies one partner: a second account opting in on the same browser takes the push address over. Partners and Group screens reload when the signed-in Google account changes. The Map places sheet no longer overlaps the map.
- **Checks (actual output):** `npm run ship:production` gate passed (1192 passed, 24 skipped; CSS 23.0 of 25 KB; 175 routing cases). Post-deploy curl checks are in the session reply.
- **Rollback:** `npx wrangler rollback --env production`. The migration is an index only and can stay when rolling back the app.
- **Known testing note:** windows of one Chrome profile share one sign-in cookie, so two IDs need separate profiles or Incognito.
- **Not verified:** nobody has yet created or renamed a group on production; the join-code complaint was not reproduced (production had no groups when checked).

## Production release 3: groups on, uniform sizes, countdown and map tidy — 2026-11-28 IST

- **Who:** owner said "deploy" in chat; Claude Code (agent) deployed. Independent reviewer: NONE. **Legal sign-off: none**; counsel review (OQ-024) and the group notice are still open. Engineering readiness only.
- **Source and environment:** commit `ab01103` on `main`, production. App Worker `pushkara-mitra-production` version `09e18272-7630-401e-b87c-3915a745e2b8`. The admin Worker was not redeployed.
- **What changed:** real groups (create, join, members) on in production via `FLAG_GROUPS` and the release build; live position sharing, metrics and device location stay off. Uniform control sizes on all screens (40px controls, 36px chips, small switches; the 48px minimum was dropped by the owner), countdown rings at 75% with bolder numbers, Map tab without the prototype banner and with its notes at the bottom. The sponsor strip stays hidden in production (sample content only, OQ-044).
- **Checks (actual output):** `npm run ship:production` gate passed (1190 passed, 24 skipped; CSS 23.0 of 25 KB; 175 routing cases). After deploy, see the owner's phone check; curl checks are in the session reply.
- **Rollback:** `npx wrangler rollback --env production`; to switch groups off alone, remove `FLAG_GROUPS` and redeploy.
- **Not verified:** the new look has not been viewed on a device by the agent.

## Production release 2: sign-in, partners and phone notifications on — 2026-11-28 IST

- **Who:** owner asked for sign-in and VAPID on production in chat; Claude Code (agent) built, set secrets and deployed. Independent reviewer: NONE. **Legal sign-off: none.** Counsel review (OQ-024) and the other legal gates are still open; this entry is engineering readiness only and certifies no compliance.
- **Source and environment:** commit `bde3ce4` on `main`, production. App Worker `pushkara-mitra-production` version `2d0bbf03-c3c4-4cfe-9e61-87f53a2d6356`; admin Worker `pushkara-mitra-admin-production` version `b3fb40c3-11cb-4c20-94e2-614e5db17d9d`.
- **What changed:** new build mode `release` (`npm run build:web:production`, used by `ship:production`) compiles in Google sign-in and partners; groups, metrics, device location and sample rows stay off (guard: `tests/guards/google-signin-config.test.ts`). Production vars: public `GOOGLE_CLIENT_ID`, `FLAG_PARTNERS` on both Workers. Secrets set on production (values never shown): app `SESSION_SECRET`, `VAPID_PUBLIC_KEY`, `FLAG_PARTNER_PUSH`; admin `VAPID_PRIVATE_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_SUBJECT`, `FLAG_PARTNER_PUSH`. The VAPID pair is new, not the staging pair.
- **Checks (actual output):** `npm run check` 1190 passed, 24 skipped; `npm run gate` budgets within, 175 routing cases passed. After deploy: `/healthz` 200 `{"status":"ok"}`; home page 200 with the Google sign-in CSP and COOP `same-origin-allow-popups`; `/api/v1/partners/me` without a session 401; admin address 302 to Access.
- **Not verified:** no real Google sign-in, partner approval or phone notification has been run on production yet. The Google console origin `https://pushkaramitra.app` was shown saved by the owner; propagation can take a while.
- **Rollback:** `npx wrangler rollback --env production` (app) and the same with `-c wrangler.admin.toml` (admin). To switch partners off alone, remove `FLAG_PARTNERS` on both Workers and redeploy; to stop only phone messages, delete `FLAG_PARTNER_PUSH`.
- **Open:** native review of te/hi strings, counsel and legal gates, paid plan (OQ-028), groups/metrics/location decisions.

## Production deployed, first release (flags off) — 2026-11-28 IST

- **Who:** owner approved migrations and deploy in chat on 2026-11-28; Claude Code (agent) ran them. Independent reviewer: NONE. Legal sign-off: none; counsel review is still pending (OQ-024) and this is not a compliance claim.
- **Source and environment:** commit `5c2b3e8` on `main`, production. App Worker `pushkara-mitra-production` (version `a9b229e9-fa3d-4061-86f2-23ed61fd59cc`) at `https://pushkaramitra.app`; admin Worker `pushkara-mitra-admin-production` (version `56f43619-dd1e-4d92-8cc0-db3d117d82ff`) at `https://admin.pushkaramitra.app`, behind its own Cloudflare Access application.
- **Database:** migrations 0007 to 0010 applied to production D1 (`pushkara-mitra-production`); `0010` listed as applied and `partner_push` present.
- **Decision:** ADR 0004 Amendment 3 (owner option A): production uses an unused SQLite Durable Object namespace because Workers Free refuses `new_classes` (error 10097). No location is stored; the guard `tests/guards/wrangler-config.test.ts` was updated.
- **Checks (actual output):** `npm run ship:production` gate passed (1189 tests, 24 skipped; budgets within; 175 routing cases). `/healthz` returned 200 `{"status":"ok"}`; home page 200 with HSTS and the strict CSP; admin address redirected to Access login with the correct AUD; the owner then logged in and saw the Growth dashboard (all zeros, as expected).
- **Off in this build:** Google sign-in, groups, partners, push, metrics and device location are compiled out of the production build and no `FLAG_*` is set. Samples are hidden. The Google client ID is not in production config; turning sign-in on is a separate release with its own legal gates.
- **Rollback:** `npx wrangler rollback --env production` (app) and the same with `-c wrangler.admin.toml` (admin); removing a custom domain in the dashboard takes that address offline.
- **Open:** production VAPID keys (not generated), production `SESSION_SECRET` (needed once sign-in is on), counsel and the other legal gates, paid plan (OQ-028).

## Secrets-scan false positives cleared — 2026-11-28 02:55:27 IST

- **Who:** owner approved; Claude Code (agent). Independent reviewer: NONE. Legal sign-off: none.
- **Done:** Security `secrets-scan` failed from `4ed9bc8` on two findings, both a list of screen names read as a key. Added both fingerprints to `.gitleaksignore` and reworded the line. No credential was involved.
- **Check:** gitleaks 8.30.1 (checksum verified) run locally over git history, and `npm run gate`, before the push.

## Production configuration added to the repository (A12) — 2026-11-28 02:21:17 IST

- **Who:** owner said "do the changes now"; Claude Code (agent). Independent reviewer: NONE. Legal sign-off: none.
- **Done:** production D1 binding and daily cron in `wrangler.toml`, no flags or sign-in; production admin Worker in `wrangler.admin.toml` without Access values, so it answers 503. Nothing applied to the Cloudflare account, nothing deployed.
- **Check (PowerShell, `npm run check`):** 77 test files passed, 1 skipped; 1164 tests passed, 24 skipped. Production dry run of both Workers succeeded (admin dry run before the last comment-only edit to `wrangler.toml`).
- **Next (owner):** Access application for the production admin Worker, production Google client and domain, approval to apply migrations 0007 to 0009. The at-a-glance counts above are not yet updated.

## WHO DID WHAT — three people, from git history (429 commits, 20 active days, 2026-11-02 to 2026-11-27)

Times are IST (commit times). The work is grouped under the three people: **GKM Raju** (GitHub `gkmraju`, git name `Twisted_Arrow`; includes the Codex and Claude agent sessions), **Aditya** (includes Siddhu, same person) and **Amrutha** (`amruthamudunuru39`; the entries credit them as LEAD). Claude and Codex commits are counted under the person whose session they belong to. Git does not record whose session each agent commit came from, so all Claude and Codex commits are placed under GKM Raju (owner-directed work: ADR 0011 decisions, the 2026-11-14 direct-deploy rule); correct this if a session belonged to someone else. No independent reviewer is recorded unless an entry says so.

Not a person: 27 commits by dependabot and github-actions (dependency updates, release pull requests) are listed as "automation" in the timeline below.

## TIMELINE BY DAY — every active day, commit times (IST)

Entries that say "time not recorded" fall on these days. No commits on 11-08, 11-13, 11-16 to 11-18, 11-22.

| Date       | Commits | First to last commit                 | By                                                 |
| ---------- | ------- | ------------------------------------ | -------------------------------------------------- |
| 2026-11-27 | 13      | 08:20 to 21:42                       | GKM Raju 13                                        |
| 2026-11-26 | 9       | 00:08 to 21:44                       | GKM Raju 8, Aditya 1                               |
| 2026-11-25 | 5       | 18:41 to 22:23                       | Aditya 3, GKM Raju 2                               |
| 2026-11-24 | 21      | 07:08 to 22:35                       | GKM Raju 21                                        |
| 2026-11-23 | 14      | 18:44 to 23:08                       | GKM Raju 14                                        |
| 2026-11-21 | 25      | 15:35 to 22:49                       | Aditya 18, GKM Raju 7                              |
| 2026-11-20 | 20      | 12:05 to 22:09                       | GKM Raju 20                                        |
| 2026-11-19 | 15      | 19:31 to 23:06                       | GKM Raju 14, automation 1                          |
| 2026-11-15 | 52      | 10:06 to 23:08                       | GKM Raju 46, Amrutha 6                             |
| 2026-11-14 | 33      | 00:34 to 23:31                       | GKM Raju 26, automation 5, Aditya 2                |
| 2026-11-12 | 8       | 19:43 to 20:12                       | GKM Raju 8                                         |
| 2026-11-11 | 20      | 19:38 to 22:47                       | GKM Raju 19, automation 1                          |
| 2026-11-10 | 62      | 07:27 to 22:29                       | GKM Raju 51, automation 7, Amrutha 4               |
| 2026-11-09 | 5       | 13:58 to 19:25                       | GKM Raju 3, automation 2                           |
| 2026-11-07 | 13      | 11:43 to 20:09                       | Aditya 9, GKM Raju 2, automation 2                 |
| 2026-11-06 | 7       | 07:11 to 19:07                       | GKM Raju 7                                         |
| 2026-11-05 | 30      | 05:40 to 22:54                       | Aditya 16, GKM Raju 10, automation 3, Amrutha 1    |
| 2026-11-04 | 35      | 08:23 to 23:43                       | GKM Raju 33, automation 2                          |
| 2026-11-03 | 32      | 10:48 to 23:49                       | GKM Raju 16, Aditya 13, automation 2, Amrutha 1    |
| 2026-11-02 | 10      | 13:16 to 23:36                       | Amrutha 6, GKM Raju 2, automation 2                |
| **Total**  | **429** | 2026-11-02 13:16 to 2026-11-27 21:42 | GKM Raju 322, Aditya 62, Amrutha 18, automation 27 |

# Entries (newest first)

**Ordering:** newest update first; older entries follow below. All entry-heading times are IST (UTC+05:30). Historical entry timestamps are their recorded Git commit times, not invented execution times. Where exact execution time or individual attribution is unavailable, say so explicitly.

**Standing update convention:** on every completed task, prepend a new timestamped entry immediately below this reporting guide. Use `YYYY-MM-DD HH:mm:ss IST`. Preserve earlier entries below it; do not append new progress at the bottom. Commit directly on `main`, without branches or PRs (owner direction 2026-11-14, `CLAUDE.md`). Historical instructions to append entries are superseded by this convention.

**Accountability required in every entry:** task and outcome; actual implementer/agent; accountable human owner; independent reviewer and actual review state; evidence (commit/PR/issue and exact checks); blockers; next action and its owner. Distinguish GitHub commit author, agent execution, verification, human review, merge and deployment. Never infer approval from a merge or tick another person's review. Unknown actor/time/reviewer stays `UNKNOWN`; a requested review is not a completed review.

## Partner phone notifications built (staging, flag off) — 2026-11-28 IST

- **Who:** owner approved ADR 0020 (answers recorded in it); Claude Code (agent). Independent reviewer: NONE. Legal sign-off: none.
- **Done:** migration `0010_partner_push.sql` (table `partner_push`; `consent_ledger` rebuilt with purpose `partner_push`) **applied to the staging D1**; app routes `POST /api/v1/partners/push` and `/push/off`; `/partners/me` carries `push` only while the flag and public key exist; admin Worker sends empty Web Push after a nudge (`src/admin/push.ts`, VAPID signing with WebCrypto, no new package), per-nudge cap 40, per-partner 3 an hour and 10 a day, push address allow-list (Google, Mozilla, Apple, Microsoft hosts), redirects not followed; address deleted on opt-out, suspend, reject, erase, 404/410, 30 days of failures and the 14 July 2028 sweep; service worker `push` and `notificationclick` handlers (fixed English text, opens `#/partners`); Partners screen card "Phone notifications"; `scripts/generate-vapid.mjs`; runbook section; guard `tests/guards/partner-push.test.ts` and `tests/worker/partner-push.test.ts` (19 tests).
- **Check (PowerShell):** `npm run check`: 79 test files passed, 1 skipped; 1188 tests passed, 24 skipped; lint, typecheck and format clean. `npm run gate`: build and budgets within (CSS 22.7 of 25 KB gzip), 175 routing cases passed.
- **Not verified:** no real push was sent to any phone or push service (no keys exist yet); iPhone (Home Screen only) and Android delivery; the new Telugu and Hindi settings strings (`pv.push.*`) are agent drafts awaiting native review. The deployed staging build has not been looked at.
- **Switched off:** `FLAG_PARTNER_PUSH`, `VAPID_*` are not set anywhere, so nothing is visible or sent.
- **Owner needs to supply:** the `VAPID_SUBJECT` contact address (not chosen yet); then run `node scripts/generate-vapid.mjs` and set the keys per the runbook (the private key never goes into chat). The production D1 still needs migration 0010 with the others.
- **Next:** with the owner's address and keys, switch on for staging and try on an Android phone and an iPhone.

## Partner nudge notifications: ADR and threat model — 2026-11-28 IST

- **Who:** owner asked to start with the ADR and threat model (owner could not log in to Cloudflare, so production domain and Google client wait); Claude Code (agent). Independent reviewer: NONE. Legal sign-off: none.
- **Done:** `docs/decisions/0020-partner-nudge-push.md` (status Proposed): opt-in Web Push on top of approval, empty pushes with fixed text, admin Worker sends with a Worker-only VAPID key, per-partner caps, 40-per-nudge cap on the free plan, deletion rules, kill switch `FLAG_PARTNER_PUSH`, threat table. Added DI-26, CON-08, OQ-048 and a pointer in `docs/security/threat-model.md`. Documentation only: no code, migration or secret; prettier run on the edited files.
- **Unverified:** iPhone and Android delivery behaviour (needs real phones in staging); push-service terms and cross-border wording (counsel, OQ-048).
- **Owner decisions needed before any build:** approve the design; `VAPID_SUBJECT` contact address; native review of the notification wording; the 40 cap until OQ-028.
- **Still waiting on owner:** production domain and production Google client (Cloudflare login).

## Records refreshed for default-on sharing and contact emails — 2026-11-27 21:18 IST (`76989d1`; runbook 21:42 `a71ea2d`)

- **Who:** owner said go ahead; Claude Code (agent). Independent reviewer: NONE. Legal sign-off: none.
- **Done:** ADR 0017 item 3 and its coercion row, and CON-02 in the consent register, now describe sharing as off until the first recorded agreement and on when the screen opens afterwards; DI-25 added for Contact us emails (held in the owner's mailbox, at least one year). DI-11 and DI-16 needed no change: they do not mention sharing defaults. OQ-047 already records the accepted wording. Documentation only; prettier clean, no code changed.
- **Open for the owner:** deletion of Contact us emails after a year is manual; say if it should go into `docs/operations/runbook.md`. Counsel items stay for launch day.

## Partner retention sweep built — 2026-11-27 21:12 IST (`c7bc983`)

- **Who:** owner gave the dates ("26 June 2027 till 07 July 2027, buffer of one more week"); Claude Code (agent). Independent reviewer: NONE. Legal sign-off: none.
- **Assumption to confirm:** the one-week buffer is added to the event end (7 July 2027 becomes 14 July 2027) and the one-year retention then runs to **14 July 2028**. Say if you meant the retention to end at 7 July 2028 plus a week instead (the same date) or something else.
- **Done:** `src/retention.ts` holds the dates; `purgePartners` in `src/db/repository.ts` does nothing before 14 July 2028 and then deletes all partner rows, their reads and updates and blanks them in the audit trail; the existing daily cron (`src/index.ts`) calls it. Test: `tests/worker/partner-purge.test.ts` (before the date nothing is deleted, on the date everything is).
- **Check (PowerShell, `npm run check`):** 77 test files passed, 1 skipped; 1164 tests passed, 24 skipped; lint, typecheck and format clean. Not run against staging data.
- **Next:** refresh DI-11, DI-16 and OQ-047 text on default sharing; add a data-inventory row for contact emails.

## Partner 18+ confirmation built — 2026-11-27 20:47 IST (`42425f1`)

- **Who:** owner said yes to starting with it; Claude Code (agent). Independent reviewer: NONE. Legal sign-off: none.
- **Done:** the partner apply form has a second required tick, "I confirm that I am 18 years old or older" (`pv.adult`, en/te/hi); the button appears only when both are ticked; the client sends `adult: true` and the server (`src/routes/partners.ts`) answers 400 without it. Nothing new is stored: it is a declaration at apply time. Tests updated and one added (`adult: false` refused).
- **Check (PowerShell, `npm run check`):** 76 test files passed, 1 skipped; 1162 tests passed, 24 skipped; lint, typecheck and format clean.
- **Not verified:** the form on staging (owner to look after the deploy). **Pending owner review:** te and hi `pv.adult` (listed in `language-review-o1.md`).
- **Next:** partner retention sweep (needs the event end date), then refresh DI-11, DI-16 and OQ-047 text on default sharing.

## Owner decisions and review record — 2026-11-27 20:06 to 20:42 IST (`ef3a442` to `e952abd`)

- **Who:** owner (`gkmraju`) gave the answers below in the session; recorded by Claude Code (agent). Independent reviewer: NONE. Legal sign-off: none.
- **Owner statements:** phones checked working fine; "Telugu and Hindi review done by GKM Raju on 26.11.2026" (recorded in `language-review-o1.md` and the `reviewedBy` meta of te.json and hi.json; the statement named no keys, so recorded as covering strings added up to 2026-11-26, no corrections).
- **Decided:** OQ-045 keep volunteer river reports with current wording; OQ-046 partners kept one year after the event, adults only; OQ-047 names, Map pins and Contact us accepted as built; OQ-026 accept D1 in APAC and disclose it; OQ-029 one consolidated English notice (`docs/legal/privacy-notice-consolidated-draft.md`, NEEDS REVIEW). **Still open:** OQ-028 (paid plan; owner chose to decide later); counsel items on launch day (OQ-024).
- **Not built yet (agent tasks):** 18+ confirmation on partner apply with te/hi strings; partner retention sweep (needs the event end date); refresh DI-11, DI-16, OQ-047 text on default sharing; te/hi of the consolidated notice after the English is settled.
- **Checks:** prettier clean on edited docs; no code changed.

## Production readiness list — 2026-11-27 19:56 IST (`9df0b97`)

- **Who:** owner said "Next"; Claude Code (agent) took task 4 of the 2026-11-26 list (tasks 1 to 3 are already committed: `36ea08c`, `c3f7b88`, `f824276`). Independent reviewer: NONE.
- **Done:** added `docs/operations/production-readiness-list.md`: ordered, owner-gated steps (production D1, migrations 0001 to 0009, vars, flags, daily sweep cron, separate admin Worker with its own Access, notices, release, post-deploy checks) and the rollback route. Documentation only; nothing applied to any Cloudflare account. Found while writing: `wrangler.toml` has no production D1 binding, cron or flags, and `wrangler.admin.toml` has no production environment. The production D1 state is UNKNOWN until read from the account. Check: prettier clean.
- **Next:** task 5 (partner nudge notifications: ADR and threat model first, no build before owner approval). Owner tasks from 2026-11-26 are unchanged.
- **Legal:** no sign-off recorded.

## End of day 2026-11-26 21:44:19 IST: group names, map pins, Contact us, Design B, one style sheet

- **Who:** owner Krishna Murthy Raju G (`gkmraju`) asked for the changes below and to call it a day; implemented and recorded by Claude Code (agent). Independent reviewer: NONE. All commits pushed straight to `main` (owner direction 2026-11-14); staging redeployed by CI on each push.
- **State now:** `main` at `ed5c566` plus this entry, working tree clean. CI, Security, Supply chain, Scorecard and Deploy staging passed on every pushed commit today (GitHub Actions run list); staging `/healthz` 200 `{"status":"ok"}` after the last deploy. Last local `npm run gate` (PowerShell): lint, typecheck, format clean; 74 test files passed, 1152 passed, 24 skipped; build and budget within (CSS 22.7 of 25 KB gzip); 175 routing cases passed. Production **not deployed**; production D1 still at migration 0006.
- **Done today:**
  1. `cf2295f` Group: each member's first name from sign-in kept on their membership row (migration 0009, `membership.display_name`, DI-24); new `GET /api/v1/groups/{id}/members` (members only, per-group handles, never the pseudonym); Group screen lists everyone, online or not. **Migration 0009 applied to the staging D1** before the deploy (`wrangler d1 migrations apply pushkara-mitra-staging --env staging --remote`).
  2. `cf2295f` Map tab joins the group's live room while open: named pins for members who share, member list and share switch below (ADR 0017 item 4 amended). Sharing still stops when the screen closes; consent wording now says "Group or Map screen".
  3. `cf2295f` Partners: approved role shown; an approved or pending partner can ask for another role or ghat, back to pending for staff (suspended or rejected cannot); Me links to Partners / Volunteers (ADR 0019 item 9).
  4. `cf2295f` Me: Contact us (adverts, partner, suggestion, problem, other; name, optional 10-digit number, details) opens the person's own email app with a `mailto:` link to the address already on the Privacy screen; the app sends and stores nothing. Privacy guard allows mail links in `features/contact/ContactUs.tsx` only (no `tel:`/`sms:`); the Me-tab test now checks the sign-in part has no phone field.
  5. `0de2956` Sign-in notes and Delete screen: "we keep nothing on our servers" replaced with what is actually kept (sign-in record, consents, group membership with first name, partner request), "location never saved".
  6. Design B chosen by the owner from three mocks (A dark glass copy, B dashboard style on a light solid base, C layout only; claude.ai/artifact/5dyhuMTyA4b4sP3eRPgkMM): `c7c587f` foundation and Me tab, `ef6d544` remaining screens (icon tiles, member colours shared by list avatar and map pin, Partners sections as cards, gutter fixes). Space Grotesk headings left out: default-language fonts are 91.2 of 100 KB.
  7. `d74c274` `app.css`, `glass.css` and `design-b.css` merged into one `web/src/shared/ui/styles.css` (same cascade). Removed only declarations a later identical selector always overrides, classes no code uses, and the unused `--dawn-*` variables. Verified by dumping the computed style of every element and pseudo-element on all 14 screens x light/dark/outdoor x 390/600 px before and after: 0 differences (two baseline runs also matched exactly).
  8. `c7c587f`, `ed5c566` Home: logo no longer overlaps the Sponsored strip (a glass rule had set the hero padding to 0 and the float lifted it 5 px); countdown English line readable; top of Home compacted so Quick access shows on the first screen; Theme button has a down arrow; Install banner on Home only.
  9. Records: OQ-047 (member names and Map pins, notice wording), DI-24, ADR 0017 and ADR 0019 amended.
- **Verified by the agent:** the commands above; screenshots at 390 px in light, dark and outdoor for Home, Me, Help, Group, Partners, Travel, Map (signed out only: signed-in Group, Map pins and Partners need the live server). **Not yet checked by anyone:** signed-in Group with two accounts (names, offline members, colours), Map pins, Change my role, Contact us opening an email app, the new Telugu and Hindi strings.
- **Owner tasks:** (1) phone check once Me shows "Build ed5c566 staging": Group and Map with two accounts, Change my role (then admin tab shows pending), Contact us, Theme arrow and dark mode; plus yesterday's admin Hide and Aditya's splash, countdown and admin look; (2) native review of today's te/hi strings (`contact.*`, `map.group.*`, `pv.change.*`, `pv.roleName.*`, `pv.status.approvedAs`, `me.partner.*`, `me.profile.*`, `account.rememberedNote`, `account.memoryOnly`, `delete.what`, changed `group.live.*`); (3) open decisions: OQ-045, OQ-046, OQ-047, OQ-028, OQ-026, OQ-029; OQ-024 on launch day only.
- **Next agent tasks, in order:** (1) scheduled clean-up of ended groups (expired groups are not purged, so first names would stay; needed for the new "we keep only what you share" wording); (2) privacy notice draft updates for member names, Map pins, Contact us, favourites and colour (NEEDS REVIEW); (3) render tests for volunteer tags and favourites order, and a review of Aditya's changes for reduced motion and text size (open since 2026-11-25); (4) production readiness list: migrations 0007, 0008, 0009 on the production D1, admin Worker with its own Access, production flags off, rollback route; nothing applied without the owner's release approval; (5) partner nudge notifications: ADR and threat model first.
- **For other developers:** all styles are now in `web/src/shared/ui/styles.css` (section 1 base, 2 glass refinements, 3 Design B); change a rule in place instead of overriding it further down, and keep CSS under the 25 KB gzip budget. New screen states that touch a person's data need a DI row and, if wording changes, an OQ entry. Run checks in PowerShell (`npm run check`; `npm run gate` before a push).
- **Rollback:** `git revert <commit>` then push (staging redeploys), or `npx wrangler rollback <version> --env staging`. Migration 0009 only adds a nullable column; the app ignores it if reverted.
- **Legal:** no sign-off recorded. Engineering readiness and legal sign-off are reported separately.

Entries of 2026-11-25 and earlier: [archive](docs/archive/PROJECT_STATUS_ENTRIES_to_2026-11-25.md).
