# Pushkara Mitra: technology stack

> **Out of date (noted 2026-12-03).** This is a snapshot of 2026-11-18. The database, maps, staff console, groups and partners described here as planned or absent now exist. See PROJECT_STATUS.md for the current state.

Prepared 2026-11-18 (IST). "Used today" is checked against `package.json`, `wrangler.toml` and the CI workflows at `main` `399d7ef`. "Planned" comes from ADRs 0015, 0016, 0021 and 0022 and is not built yet. Version numbers are the ranges in `package.json`.

## 1. Used today

### What pilgrims see (frontend)

| Technology                                     | Plain description                                                                      |
| ---------------------------------------------- | -------------------------------------------------------------------------------------- |
| Preact 11                                      | A very small library for building the screens. Good for low-cost phones.               |
| Preact Signals                                 | Keeps the screen in step with the data with little code and little work for the phone. |
| preact-iso                                     | Moves between pages (Home, Ghats, Map and so on).                                      |
| preact-render-to-string                        | Turns screens into plain HTML text. Used in the build and tests.                       |
| TypeScript 6 (strict)                          | JavaScript with type checking, so many mistakes are caught before the app runs.        |
| Vite 8                                         | The tool that bundles the app into small files.                                        |
| Progressive Web App (PWA)                      | Lets the website install like an app and open without internet.                        |
| Service worker                                 | A background helper that saves the app's core files so it works offline.               |
| Plain CSS with design tokens                   | Styling with shared colours and sizes. No heavy styling library.                       |
| Translation files (Telugu, English, Hindi)     | Text for each language lives in JSON files; Telugu is the default.                     |
| Roboto, Noto Sans Telugu, Noto Sans Devanagari | Fonts stored in the app (free SIL OFL licence), so no outside font request.            |

### What runs on the server (backend and hosting)

| Technology                      | Plain description                                                                              |
| ------------------------------- | ---------------------------------------------------------------------------------------------- |
| Cloudflare Workers (TypeScript) | The one small service the app talks to. It runs close to users and needs no servers to manage. |
| Workers Static Assets           | Serves the app's files from the same service.                                                  |
| Durable Objects                 | Cloudflare feature for live shared state. A placeholder exists for group location.             |
| Web Crypto (HMAC-SHA256)        | Signs the sign-in cookie so it cannot be forged.                                               |
| Google Identity Services        | The "Sign in with Google" button; our service checks Google's signed proof of identity.        |
| Wrangler 4                      | Cloudflare's tool for running locally and deploying.                                           |
| Node.js 22 and npm              | Used to build, test and package everything.                                                    |

### Quality checks (testing and code standards)

| Technology                           | Plain description                                                            |
| ------------------------------------ | ---------------------------------------------------------------------------- |
| Vitest 5                             | Runs the automatic tests (647 pass today).                                   |
| Cloudflare Vitest plugin and workerd | Runs service tests in the same engine used in production.                    |
| Istanbul coverage                    | Shows how much of the code the tests touch.                                  |
| ESLint and typescript-eslint         | Flags risky or inconsistent code.                                            |
| Prettier                             | Keeps code formatting consistent.                                            |
| commitlint                           | Requires clear, structured commit messages.                                  |
| Headless Chrome smoke test           | A script that opens the built app in a real browser, online and offline.     |
| Custom guard tests                   | Tests that fail the build if rules are broken, such as saving location data. |
| Size-budget and routing scripts      | Fail the build if the app gets too big or its web addresses misbehave.       |

### Delivery and security automation

| Technology                       | Plain description                                              |
| -------------------------------- | -------------------------------------------------------------- |
| GitHub and GitHub Actions        | Stores the code and runs all automatic checks on every change. |
| Cloudflare (staging environment) | Where each change is published first for testing.              |
| CodeQL and Semgrep               | Scan the code for security flaws.                              |
| Gitleaks                         | Looks for passwords or keys accidentally committed.            |
| OSV-Scanner                      | Checks libraries against lists of known vulnerabilities.       |
| CycloneDX SBOM                   | A parts list of every library in the app.                      |
| license-checker                  | Confirms every library's licence is allowed.                   |
| OpenSSF Scorecard                | Scores the project's security habits.                          |
| release-please                   | Automates version numbers and release notes.                   |

## 2. Planned (decided in ADRs, not built yet)

| Technology                      | Plain description                                                                                      | ADR  |
| ------------------------------- | ------------------------------------------------------------------------------------------------------ | ---- |
| Cloudflare D1                   | Small database for a few records: consent, deletion requests, moderation, staff work.                  | 0018 |
| IndexedDB                       | Storage inside the phone for notes, plans and saved ghats. Nothing is sent to us.                      | 0017 |
| Durable Objects with WebSockets | Live group location shared in memory only, never saved.                                                | 0004 |
| Hono and Hono RPC               | A light web framework with a typed link between app and service.                                       | 0016 |
| zod and @hono/zod-openapi       | Checks incoming data and produces the written API contract from the same code.                         | 0016 |
| Drizzle ORM                     | Owner-preferred tool for writing database code safely. It supports D1.                                 | 0018 |
| MapLibre GL JS                  | Draws the interactive map in the browser.                                                              | 0016 |
| OpenStreetMap data and PMTiles  | Free map data packed into one file that loads in pieces and can work offline. Credit text is required. | 0016 |
| Cloudflare R2                   | File storage for the map file.                                                                         | 0016 |
| Cloudflare Access               | Extra-secure sign-in for staff, with multi-factor checks.                                              | 0008 |
| SOS delivery channels           | Live connection, backup web request, offline retry queue, text message, and a staff phone call.        | 0015 |

## 3. Not chosen yet

| Item                 | Status                                                                                                      |
| -------------------- | ----------------------------------------------------------------------------------------------------------- |
| SMS provider         | Not selected. MSG91 and Firebase Phone Auth were named in a brief but not evaluated. Needs India DLT rules. |
| Log storage location | Undecided. Must settle whether logs have to stay in India (OQ-007, OQ-017).                                 |
| Payments (Razorpay)  | Appears only as an example in ADR 0012. No payment feature is decided.                                      |
| Phone OTP login      | Deferred. Added later behind the existing sign-in code if needed.                                           |

## 4. Considered and not used

| Technology                    | Why not                                                                                               |
| ----------------------------- | ----------------------------------------------------------------------------------------------------- |
| Supabase (Postgres)           | Superseded by ADR 0022. May return later if a real need appears; the code is built so it can swap in. |
| Clerk                         | Superseded by ADR 0022. Extra vendor, per-user cost risk, and Google sign-in already works.           |
| Astro, plain JavaScript shell | Rejected in ADR 0011 in favour of Preact.                                                             |
