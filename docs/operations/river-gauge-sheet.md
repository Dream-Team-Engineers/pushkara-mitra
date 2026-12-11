# River level from the CMS Sheet (staff guide)

Status: **built, switched off.** Added 2026-12-11 (gap review). Nothing is shown until the owner decides the source and labelling (OQ-053), migration 0017 is applied, and `FLAG_RIVER` is set to `enabled`. The readings are an information aid, never a flood warning.

## How it works

1. Each morning a staff member opens the Central Water Commission (CWC) daily flood bulletin and copies the Godavari readings for Rajahmundry (Rajamahendravaram) and Dowleswaram into the CMS Google Sheet, tab `river_gauge`.
2. Every 15 minutes the Worker reads that tab (only where `FLAG_RIVER` is on and `RIVER_FEED_URL` is not set), checks each row and stores the good ones in D1 (`cms_river_gauge`). Bad rows are skipped and listed in `fetch_log` with their row number.
3. `GET /api/public/river` serves readings that are at most 12 hours old. A row nobody updated stops showing by itself, and the Conditions tile and Ghats banner fall back to "No data".

If the owner later picks a machine-readable feed, setting `RIVER_FEED_URL` (https only) replaces the Sheet, and the Sheet tab is no longer read.

## The `river_gauge` tab

First row is the header, exactly these names. One row per station; a repeated station keeps its first row.

| Column        | Example                                 | Rule                                                      |
| ------------- | --------------------------------------- | --------------------------------------------------------- |
| `station`     | `rajahmundry`                           | `rajahmundry` or `dowleswaram`                            |
| `level_m`     | `14.25`                                 | Metres, as printed in the bulletin                        |
| `warning_m`   | from the bulletin                       | The station's warning level in metres                     |
| `danger_m`    | from the bulletin                       | The station's danger level in metres, not below warning   |
| `trend`       | `rising`                                | Optional: `rising`, `steady` or `falling`                 |
| `observed_at` | `2026-12-11T08:00+05:30`                | The bulletin's reading time, with `+05:30` (or `Z`) on it |
| `source`      | `CWC daily flood bulletin, 11 Dec 2026` | Name and date of the bulletin the numbers came from       |

Do not invent or estimate a number. If the bulletin is late or a station is missing, leave the old row: it expires after 12 hours.

## Before switching on (owner, then a deploy)

1. OQ-053: owner decides the source, who copies it, how an official reading is labelled in an independent app, and records the source's reuse terms in `docs/legal/licence-register.md`. NEEDS REVIEW.
2. Native Telugu and Hindi review of the `conditions.riverGauge*` strings.
3. Apply migration 0017 to the environment: `npx wrangler d1 migrations apply DB --env staging --remote` (production: `npm run db:apply:production`).
4. Add the tab to the Sheet with the header row above and today's readings.
5. Add `FLAG_RIVER = "enabled"` to that environment's vars in `wrangler.toml` and deploy. Check `/api/public/river` answers 200 with two items, then the Conditions tile.

Rollback: remove `FLAG_RIVER` and deploy. The table can stay; nothing reads it with the flag off.
