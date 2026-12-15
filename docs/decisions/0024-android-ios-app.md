# 0024. Ship Android and iOS apps

Status: **Owner decided on 2026-12-11 (IST) to ship Android and iOS apps, and on 2026-12-15 (IST) to build them with Capacitor (option A), by instruction in the requesting session.** Application ID `in.pushkaramitra.app` chosen by the owner on 2026-12-15. Independent review not done. Android only so far; iOS needs a Mac and an Apple account (OQ-082).

## Decision

Pushkara Mitra ships as Android and iOS apps. This changes the PWA-only baseline (ADR 0003, ADR 0011). The Cloudflare Worker backend stays.

## Options for the build (option A chosen 2026-12-15)

| Option                                                         | Benefits                                                  | Risks and costs                                                                                                               |
| -------------------------------------------------------------- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| A. Capacitor shell around the current Preact app (recommended) | Reuses the screens, translations and tests; shortest path | Offline caching, sign-in and links need rework inside a web view; a store may reject an app that adds little beyond a website |
| B. React Native rewrite                                        | Native screens                                            | Every screen rebuilt and retested                                                                                             |
| C. Flutter rewrite                                             | One native code base                                      | Every screen rebuilt in a new language                                                                                        |

## Benefits of apps

Store presence that pilgrims can search for, and access to native notification and location features.

## Risks, costs and security implications (NEEDS REVIEW)

- Paid developer accounts, store review time, and a slower path for urgent fixes during the festival.
- App signing keys must be stored and recovered safely; none belong in this repository.
- Location rules (ADR 0004) apply unchanged. No background location is approved by this ADR.
- New dependencies need licence review before adoption.
- Store listing, data disclosure and sign-in rules must be checked against the current Apple and Google policies.
- Download size and low-end Android performance need new budgets and device tests.

## What was added on 2026-12-15 (Android, tester debug build only)

- Packages `@capacitor/core`, `@capacitor/android` and `@capacitor/cli` 8.7.1 (MIT; Capacitor 8 keeps Node 22). No other plugin: no location, push, camera or storage plugin.
- `capacitor.config.ts`: bundled assets (`webDir dist/web`), no `server.url`, no cleartext, no mixed content, web debugging off. Native HTTP is on, so the Worker needs no CORS change.
- Build mode `native` (`npm run build:web:native`): the live release's feature flags, no service worker, no Google sign-in, a meta-tag CSP that adds only the Worker origin. The Worker origin is compiled in (default: the staging Worker) and must be an https origin.
- `android/` generated project: backup off, cleartext off, only the INTERNET permission, no location permission.
- `.github/workflows/android-debug.yml`: manual run, SHA-pinned actions, no secrets, builds an unsigned debug APK.

## Not authorised

Creating store accounts, publishing to a store, a release signing key, background location, push notifications, or any plugin beyond the three packages above.
