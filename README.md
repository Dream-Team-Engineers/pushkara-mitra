# Pushkara Mitra

An independent, Telugu-first, offline-capable pilgrim assistance PWA for the Godavari Pushkaralu 2027, built by Dream Team Engineers. Not an official application.

## What is here

- `src/`: the Cloudflare Worker (API under `/api/`, security headers, scheduled jobs). Entry point `src/index.ts`.
- `web/`: the Preact + Vite frontend, built into `dist/web` and served by the Worker.
- `migrations/`: D1 database migrations, applied by name in order (see `tests/guards/migrations.test.ts`).
- `tests/worker` (runs in workerd), `web/src/**/*.test.tsx` (Node), `tests/guards` (repo rules on Node).
- `docs/`: decisions (`docs/decisions`), operations runbooks (`docs/operations`), legal and compliance records.

Every risky feature is behind a switch that fails closed: a `FLAG_*` variable is on only when it is exactly `enabled` (`src/flags.ts`). Per-environment values live in `wrangler.toml`; secrets are set with `wrangler secret put` and never committed.

## Set up

Needs Node 22 (`.nvmrc`) and npm 10.

```sh
npm ci
npm run check      # lint, typecheck, tests, format check
npm run gate       # check + frontend build + size budgets + routing test
npm run dev        # build the frontend and run the Worker locally with wrangler dev
```

`npm run test:coverage` measures Worker and frontend coverage and fails below the floors in `vitest.config.ts`.

## Release

Read `CLAUDE.md` first. Staging deploys from CI on every push to `main` (`.github/workflows/deploy-staging.yml`), which first applies any new D1 migrations to the staging database (`npm run db:apply:staging` does the same by hand). Production is deployed by an owner with `npm run ship:production`, after checking pending database migrations with `npm run db:pending:production`. A proposal to deploy production from CI is in `docs/proposals/PRODUCTION_CI_DEPLOY.md`.

Current state of the work: `PROJECT_STATUS.md`. Open decisions: `docs/decisions/OPEN_QUESTIONS.md`.
