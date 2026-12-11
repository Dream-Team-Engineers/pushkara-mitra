# Deploy production from CI (proposal)

Status: **PROPOSED, not active.** Prepared 2026-12-11 from the code gap review (gap 10). Nothing here changes `.github/workflows/deploy-production.yml`, which stays a failing stub guarded by `tests/guards/production-release.test.ts` until the owner decides. No secret, environment or repository setting is changed by this proposal.

## Why

Production is deployed from a laptop with `npm run ship:production`. That leaves no record in GitHub of which commit went live, depends on the laptop's checkout being clean, and has already shipped once with the size check skipped (release 20). Staging already deploys from CI with the full gate.

## What the workflow would do

Started by hand (`workflow_dispatch`) with a release tag, never on push. It checks out the tag, runs the same gate and smoke test as staging, refuses to go on if production D1 has migrations not yet applied (unless the person starting it ticks the box to apply them first), deploys, and checks `/healthz`. The `production` GitHub environment would hold the Cloudflare token and require an owner's approval before the deploy job starts.

```yaml
name: Deploy production

on:
  workflow_dispatch:
    inputs:
      ref:
        description: Release tag to deploy (for example v1.13.0)
        required: true
        type: string
      apply_migrations:
        description: Apply pending D1 migrations before deploying
        required: true
        type: boolean
        default: false

permissions: {}

concurrency:
  group: deploy-production
  cancel-in-progress: false

jobs:
  check:
    name: check
    runs-on: ubuntu-24.04
    timeout-minutes: 15
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          ref: refs/tags/${{ inputs.ref }}
          persist-credentials: false
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version-file: .nvmrc
          cache: npm
      - run: npm ci
      - run: npm run gate
      - run: npm run smoke:web

  deploy:
    name: deploy-production
    needs: check
    runs-on: ubuntu-24.04
    timeout-minutes: 20
    environment: production # required reviewers: owner
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          ref: refs/tags/${{ inputs.ref }}
          persist-credentials: false
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version-file: .nvmrc
          cache: npm
      - run: npm ci
      - run: npm run build:web:production
      - name: Check production database migrations
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
          APPLY: ${{ inputs.apply_migrations }}
        run: |
          set -euo pipefail
          npx wrangler d1 migrations list DB --env production --remote 2>&1 | tee migrations.log
          if ! grep -q 'No migrations to apply' migrations.log; then
            if [ "$APPLY" != "true" ]; then
              echo "::error::Production D1 has migrations not yet applied. Re-run with apply_migrations ticked after the owner approves them."
              exit 1
            fi
            npx wrangler d1 migrations apply DB --env production --remote
          fi
      - name: Deploy to production
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
        run: |
          set -euo pipefail
          npx wrangler deploy --env production
      - name: Check the live health endpoint
        run: |
          set -euo pipefail
          for attempt in 1 2 3 4 5 6; do
            if curl --fail --silent --max-time 10 https://pushkaramitra.app/healthz | grep -q '"status":"ok"'; then
              exit 0
            fi
            sleep 10
          done
          echo "::error::Deployed, but https://pushkaramitra.app/healthz did not answer ok."
          exit 1
```

## What it needs before it can be switched on

1. Owner decision to deploy production from CI (this replaces the 2026-11-14 laptop route in `CLAUDE.md`).
2. A `production` GitHub environment with the owner as required reviewer and its own `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, created through `scripts/setup-github.sh` (CLAUDE.md rule 2), never ad hoc.
3. Replace the stub and rewrite `tests/guards/production-release.test.ts` to check the new shape: manual trigger only, tag checkout, gate before deploy, environment approval, no `pull_request_target`, every action pinned to a full SHA.
4. Legal and operational launch gates stay separate from this engineering change.

Rollback: `npx wrangler rollback --env production` returns the previous Worker version; a migration that was applied stays applied (all new migrations are expand-only, see `tests/guards/migrations.test.ts`).
