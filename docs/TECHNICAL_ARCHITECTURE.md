# Pushkara Mitra: technical architecture

> **Out of date (noted 2026-12-03).** This is a snapshot of 2026-11-18. The database, maps, staff console, groups and partners described here as planned or absent now exist. See PROJECT_STATUS.md for the current state.

Prepared 2026-11-18 (IST) against `main` at `399d7ef`. Supersedes the planning-stage [architecture.md](architecture.md) (2026-11-04) where they differ: that file predates the database and login decisions in ADRs 0013 to 0016, 0021 and 0022.

Every component below is tagged **IMPLEMENTED** (verified in the code at the commit above) or **PROPOSED** (recorded in an ADR, no code yet). Nothing here is legal advice or a compliance claim (CLAUDE.md rules 6 to 8). Plain-English version: [decisions/ARCHITECTURE_IN_PLAIN_ENGLISH.md](decisions/ARCHITECTURE_IN_PLAIN_ENGLISH.md).

## 1. System context

```mermaid
flowchart TB
  subgraph client["Pilgrim device"]
    pwa["Preact PWA (IMPLEMENTED)<br/>web/src, Telugu / English / Hindi"]
    sw["Service worker (IMPLEMENTED)<br/>versioned precache, offline shell"]
    idb[("IndexedDB (PROPOSED)<br/>notes, plans, saved ghats")]
  end
  gis["Google Identity Services<br/>sign-in (IMPLEMENTED, staging)"]
  subgraph cf["Cloudflare Worker: one deployment unit"]
    mw["Worker-first dispatch<br/>security headers, method guard (IMPLEMENTED)"]
    auth["/api/auth/*<br/>Google token check, signed cookie (IMPLEMENTED)"]
    pub["/api/public/*<br/>published content (IMPLEMENTED)"]
    assets["ASSETS binding<br/>dist/web static files (IMPLEMENTED)"]
    do["GroupLocation Durable Object<br/>memory only (stub, returns 501)"]
    d1[("D1: consent, erasure tickets,<br/>moderation, staff workflow (PROPOSED)")]
    r2[("R2: PMTiles map archive (PROPOSED)")]
    sos["SOS intake: HTTP fallback,<br/>SMS, staff alert (PROPOSED)"]
  end
  staff["Staff console + Cloudflare Access<br/>(PROPOSED)"]

  pwa --> sw --> mw
  pwa --> gis --> auth
  mw --> auth
  mw --> pub
  mw --> assets
  mw -.-> do
  mw -.-> sos
  sos -.-> d1
  auth -.-> d1
  pwa --> idb
  pwa -.-> r2
  staff -.-> mw
```

Solid arrows exist today. Dashed arrows are proposed. The Worker has no database, no R2 bucket and no secrets store binding today; its only bindings are `ASSETS` and the `GROUP_LOCATION` Durable Object namespace (`wrangler.toml`).

## 2. Runtime: the Worker (IMPLEMENTED)

Single entry point `src/index.ts`. Every response, including static assets, passes through `withSecurityHeaders` because assets use `run_worker_first = true`.

```mermaid
flowchart LR
  req["Request"] --> a{"path starts with<br/>/api/auth/ ?"}
  a -- yes --> auth["handleAuth<br/>(404 unless GOOGLE_CLIENT_ID set)"]
  a -- no --> m{"GET or HEAD?"}
  m -- no --> r405["405 Method Not Allowed"]
  m -- yes --> h{"route"}
  h -- "/healthz" --> hz["200 {status: ok}"]
  h -- "/api/demo/events" --> dm["loopback + flag only,<br/>else 404"]
  h -- "/api/public/information" --> pi["handlePublicInformation"]
  h -- "/api/public/content/*" --> pc["handlePublicContent"]
  h -- "other /api/*" --> r404["404, no asset fallthrough"]
  h -- "everything else" --> as["ASSETS.fetch"]
  auth --> sh["withSecurityHeaders"]
  r405 --> sh
  hz --> sh
  dm --> sh
  pi --> sh
  pc --> sh
  r404 --> sh
  as --> sh
```

| Route                     | Methods   | Behaviour                                                                              | Source                            |
| ------------------------- | --------- | -------------------------------------------------------------------------------------- | --------------------------------- |
| `/healthz`                | GET, HEAD | `{"status":"ok"}`, `no-store`                                                          | `src/index.ts`                    |
| `/api/public/information` | GET       | Published public information, source and freshness metadata                            | `src/routes/publicInformation.ts` |
| `/api/public/content/*`   | GET       | Published content items, `no-store` for now                                            | `src/routes/publicContent.ts`     |
| `/api/auth/google`        | POST      | Body `{credential}`; verifies the Google ID token; returns `{name, email, remembered}` | `src/routes/googleAuth.ts`        |
| `/api/auth/me`            | GET       | Current signed-in person or 401                                                        | same                              |
| `/api/auth/logout`        | POST      | 204 and clears the cookie                                                              | same                              |
| `/api/demo/events`        | GET       | Synthetic fixture, only when `LOCAL_SYNTHETIC_DEMO=enabled` on localhost               | `src/index.ts`                    |
| any other `/api/*`        | any GET   | 404, never falls through to static files                                               | `src/index.ts`                    |
| everything else           | GET, HEAD | Static assets from `dist/web`                                                          | `ASSETS` binding                  |

**Authentication.** Stateless. The Worker verifies the Google ID token (`src/security/googleIdToken.ts`, issuer and audience checked, keys fetched from Google's key endpoint). When the `SESSION_SECRET` Worker secret is set it returns a `__Host-pm_session` cookie: HttpOnly, signed with HMAC-SHA256, valid at most 7 days (`src/security/session.ts`). Nothing is stored on the server. Without the secret the person stays signed in only while the page is open. Routes exist only where `GOOGLE_CLIENT_ID` is set (staging only today).

**Security headers** (`src/security/headers.ts`): strict CSP (`default-src 'none'`, same-origin scripts and styles), `Permissions-Policy` denying geolocation, camera and others, `nosniff`, `no-referrer`, COOP and CORP `same-origin`. Where Google sign-in is on, the CSP additionally allows `accounts.google.com/gsi/` and COOP becomes `same-origin-allow-popups`.

**Durable Object** `GroupLocation`: a stub that returns 501. Rule (ADR 0004): location lives in memory only; no storage API, SQL, alarms or WebSocket attachment serialisation. Staging and preview provision the SQLite-backed class because Workers Free requires it, but it must never be used.

### Environments (`wrangler.toml`)

| Environment | Worker name                 | `workers_dev` | Notes                                               |
| ----------- | --------------------------- | ------------- | --------------------------------------------------- |
| default     | `pushkara-mitra`            | off           | Local development and tests                         |
| preview     | `pushkara-mitra-preview`    | on            | SQLite-backed DO class (Workers Free)               |
| staging     | `pushkara-mitra-staging`    | on            | `GOOGLE_CLIENT_ID` set; deployed on push to `main`  |
| production  | `pushkara-mitra-production` | off           | Workflow fail-closed; needs separate owner approval |

## 3. Frontend (IMPLEMENTED)

Preact 11 with signals, strict TypeScript, Vite (ADR 0011), served as static assets by the same Worker.

- **Structure:** `web/src/app` (router, route view), `web/src/features/*` (conditions, deleteAccount, ghats, group, help, home, map, partners, pass, privacy, settings, status, stay, travel, updates), `web/src/shared/*` (auth, data, flags, i18n, prefs, privacy, pwa, ui).
- **Languages:** Telugu (default), English, Hindi. Hindi fonts load only when Hindi text is shown (`unicode-range`).
- **Data access:** `shared/data` fetches `/api/public/*` with stale-while-revalidate and shows draft or offline states; unverified items carry provenance and `synthetic` flags.
- **Offline:** `web/build/sw.ts` generates a versioned service worker that precaches the shell, manifest and default-language fonts, and fetches Devanagari fonts on demand. It never caches `/api`, auth or admin paths (checked by the smoke test).
- **Fonts:** Roboto (Latin subset, WOFF) plus full Noto Sans Telugu and Devanagari (WOFF2). Default-language fonts 91.2 KB.
- **Budgets** (`npm run budget:web`, measured 2026-11-15 on this build): initial JS 23.9 KB gzip of 100 KB, first visit 120.7 KB of 300 KB. These are lab figures, not device measurements.

## 4. Target additions (PROPOSED, from ADRs 0015, 0016, 0021 and 0022)

| Capability                 | Design                                                                                                                                                         | ADR  |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| Small server records       | D1 tables for consent, erasure and correction tickets, moderation, staff workflow. Behind a repository module so Postgres could replace D1 later.              | 0018 |
| Device-local personal data | Notes, plans, saved ghats in IndexedDB. No server copy.                                                                                                        | 0017 |
| Contributor-only login     | Google sign-in only to submit reports. Store an opaque or salted-hash subject reference, not the email, unless a reply is needed.                              | 0017 |
| Group location             | `GroupLocation` DO over WebSocket, memory only, bounded membership. Hibernation versus non-hibernating choice deferred to measurement.                         | 0004 |
| SOS                        | WebSocket, HTTP fallback with client request ID (idempotent, rate-limited), IndexedDB retry queue, SMS, staff call. No login required. Location handling open. | 0015 |
| Maps                       | MapLibre GL with OpenStreetMap data as a PMTiles archive in R2, fetched by range requests. OSM attribution required.                                           | 0016 |
| API layer                  | Hono router with zod schemas and the Hono RPC typed client, declared via `@hono/zod-openapi` to keep the OpenAPI contract and its guard test.                  | 0016 |
| Staff                      | Cloudflare Access with MFA, JWT verified in the Worker, then role checks; audit log without location.                                                          | 0008 |
| Logging                    | Minimal structured events to an India-resident sink if CERT-In applies; no coordinates, bodies or tokens.                                                      | 0005 |

## 5. Key flows

### 5.1 Anonymous read (IMPLEMENTED)

```mermaid
sequenceDiagram
  participant P as PWA
  participant S as Service worker
  participant W as Worker
  P->>S: navigate or fetch
  alt cached shell
    S-->>P: precached HTML, JS, CSS, fonts
  else online
    S->>W: GET /api/public/information
    W-->>P: JSON with provenance, no-store
  end
  Note over P,W: No cookie, no account, nothing personal is cached
```

### 5.2 Google sign-in (IMPLEMENTED on staging)

```mermaid
sequenceDiagram
  participant P as PWA
  participant G as Google (GSI)
  participant W as Worker
  P->>G: show sign-in button (CSP allows accounts.google.com/gsi)
  G-->>P: ID token (credential)
  P->>W: POST /api/auth/google {credential}
  W->>W: verify signature, issuer, audience, expiry
  alt SESSION_SECRET set
    W-->>P: 200 + Set-Cookie __Host-pm_session (HMAC, 7 days)
  else not set
    W-->>P: 200 remembered:false (this page view only)
  end
  P->>W: GET /api/auth/me (cookie)
  W-->>P: name, email or 401
```

### 5.3 Group location (PROPOSED, ADR 0004)

```mermaid
sequenceDiagram
  participant A as Member A
  participant D as GroupLocation DO (memory)
  participant B as Member B
  A->>D: join via group code (WebSocket)
  B->>D: join via group code
  A->>D: location update
  D-->>B: relay update
  Note over D: No storage, no logs, no attachments. State vanishes when the object is evicted or the group closes.
```

### 5.4 SOS (PROPOSED, ADR 0015)

```mermaid
sequenceDiagram
  participant U as Pilgrim
  participant Q as Local queue
  participant W as Worker
  participant St as Staff console
  U->>Q: tap SOS (queued first)
  Q->>W: WebSocket, else HTTP POST with request ID
  W-->>Q: acknowledgement
  W->>St: alert + unacknowledged timer
  W-->>St: SMS fallback, then manual staff call
  Note over U,W: UI shows queued, sent or acknowledged truthfully. Open: how location is carried (OQ-035).
```

## 6. Data classification

| Data                          | Where it lives                                      | Status                                   |
| ----------------------------- | --------------------------------------------------- | ---------------------------------------- |
| Public content (ghats, info)  | Repo content, served by the Worker                  | IMPLEMENTED                              |
| Live group location           | Durable Object memory only                          | PROPOSED; rule enforced by a guard test  |
| Notes, plans, saved ghats     | Device IndexedDB                                    | PROPOSED                                 |
| Google identity (name, email) | Signed cookie on the device; not stored server-side | IMPLEMENTED (staging)                    |
| Consent and erasure records   | D1, compact rows                                    | PROPOSED; retention periods NEEDS REVIEW |
| Operational logs              | Separate sink, minimal fields                       | PROPOSED; residency unresolved (OQ-007)  |
| Children, missing-person data | Nowhere. No schema exists.                          | Blocked (ADR 0006)                       |

## 7. Delivery pipeline (IMPLEMENTED)

```mermaid
flowchart LR
  c["commit on main"] --> ci["CI: ci-lint, ci-typecheck, ci-test<br/>(coverage, build, size budget,<br/>smoke test, routing test)"]
  c --> dep["Deploy staging workflow"]
  dep --> g["check job: npm run gate<br/>+ browser smoke test"]
  g --> d["deploy-staging:<br/>build:web:staging, wrangler deploy --env staging"]
  d --> h["curl /healthz must return ok"]
  c --> sec["Security, supply chain, scorecard, release"]
```

- **`npm run gate`** = `check` (lint, typecheck, vitest, prettier) + `build:web` + `budget:web` + `test:routing`. The ship scripts and the staging workflow both run it, so local and CI paths cannot diverge.
- **Guard tests** (`tests/guards`) protect the architecture: `no-location-persistence`, `wrangler-config`, `google-signin-config`, `public-information-contract`, `public-shell`, `production-lock`, and others.
- **Rollback:** Worker versions are immutable; redeploy the previous commit. There is no database yet, so there is no data rollback problem.
- **Production** is deliberately locked until the owner approves it and the legal and security gates are met.

## 8. Known gaps and risks

- No database, sessions store, WebSocket, SOS, maps, Pilgrim Pass or staff console exists in code.
- No load test has been run. Capacity figures in ADR 0012 are arithmetic on placeholder assumptions (OQ-025). Workers Free cannot carry festival traffic (OQ-028).
- D1 and Durable Objects cannot be pinned to India (OQ-026). Residency for the few personal-data tables needs counsel.
- Google-only login excludes pilgrims without a Google account; acceptable only if the anonymous path covers their needs (OQ-059).
- Staging serves the Google CSP; production config has no `GOOGLE_CLIENT_ID` yet.
- Device testing, accessibility review and native-language review are not done.

## 9. ADR traceability

0001 record decisions · 0002 delivery (owner now works on `main`) · 0003 offline-first · 0004 ephemeral location · 0005 log minimisation · 0006 children (blocked) · 0007 repository and maintainer · 0008 identity · 0010 error tracking · 0011 frontend stack · 0012 backend and D1 · 0013 and 0014 superseded · 0015 SOS · 0016 API and maps · 0017 data minimisation · 0018 database and login direction.
