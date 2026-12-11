# 0024. Ship Android and iOS apps

Status: **Owner decided on 2026-12-11 (IST), by instruction in the requesting session (task M6).** Build approach not yet decided (OQ-082). Independent review not done.

## Decision

Pushkara Mitra ships as Android and iOS apps. This changes the PWA-only baseline (ADR 0003, ADR 0011). The Cloudflare Worker backend stays.

## Options for the build (not decided)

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

## Not authorised

Adding native dependencies, creating store accounts or publishing to a store.
