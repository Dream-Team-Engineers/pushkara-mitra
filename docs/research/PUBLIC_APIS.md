# Public APIs for maps, news, travel and weather

Researched 2026-11-29 by Claude Code (agent). This is a shortlist, not a licence clearance: every
source stays **NEEDS REVIEW** until the owner (and counsel where noted) accepts its terms (OQ-051).
Nothing here is wired into the app by this document.

## How far each entry was checked

| Mark      | Meaning                                                                  |
| --------- | ------------------------------------------------------------------------ |
| PAGE      | The agent opened the provider's own page (through a summarising fetcher) |
| LIVE      | The agent requested the endpoint and got data                            |
| SEARCH    | Search-result summary only, often third-party; confirm before relying    |
| NOT FOUND | Looked for and not found; this does not prove it does not exist          |

## Recommendation in one table

| Need            | Use                                                             | Cost / key        | Why                                              |
| --------------- | --------------------------------------------------------------- | ----------------- | ------------------------------------------------ |
| Base map        | Keep the self-hosted Protomaps PMTiles (already live)           | Free, no key      | Works offline, no third party sees the pilgrim   |
| Directions      | Google Maps URLs (a link, not an API)                           | Free, no key      | No SDK, no quota, nothing sent until the tap     |
| Weather now     | Keep MET Norway (already live)                                  | Free, no key      | CC BY 4.0, commercial use allowed (OQ-049)       |
| Warnings        | **NDMA SACHET CAP feed** (new), then IMD API after approval     | Free              | Official alerts, including Telugu lightning text |
| River level     | CWC hourly data on the National Water Data Portal (look into)   | Free (terms open) | The only lead found for official Godavari levels |
| News            | Keep publisher RSS; add official releases when a feed is found  | Free              | Paid news APIs add little for one local festival |
| Trains, flights | Keep official link-outs (OQ-040); hand-publish special services | Free              | No official public API found                     |
| Buses (APSRTC)  | Ask APSRTC / the district for official data                     | Unknown           | Community feeds exist but have no stated licence |

## Maps

| Source                                                                                | What it gives                              | Limits and terms                                                                            | Checked | Verdict                                          |
| ------------------------------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------ |
| [Protomaps](https://protomaps.com) extract (in use)                                   | Vector tiles from OpenStreetMap            | ODbL attribution; review open (OQ-036)                                                      | In repo | Keep                                             |
| [Google Maps URLs](https://developers.google.com/maps/documentation/urls/get-started) | "Directions" opens Google Maps             | No API key. 2,048 character limit                                                           | PAGE    | **Add**                                          |
| [Nominatim](https://operations.osmfoundation.org/policies/nominatim/)                 | Search and reverse geocoding               | At most 1 request/second for the whole app, no autocomplete, attribution, identifying agent | PAGE    | Build-time lookups only (as ghat geocoding does) |
| [OSM tile server](https://operations.osmfoundation.org/policies/tiles/)               | Raster tiles                               | Donated capacity; may block without notice                                                  | SEARCH  | Do not use                                       |
| [OSRM demo](https://github.com/Project-OSRM/osrm-backend/wiki/Api-usage-policy)       | Routing                                    | Non-commercial, 1 request/second                                                            | SEARCH  | Do not use in production                         |
| [Overpass](https://wiki.openstreetmap.org/wiki/Overpass_API)                          | Query places (toilets, hospitals, parking) | About 10,000 requests/day; heavy or commercial use should self-host                         | SEARCH  | Build time only                                  |
| [openrouteservice](https://openrouteservice.org)                                      | Routing, isochrones                        | Free quota; sources disagree on the number; API host is changing                            | SEARCH  | Only if in-app routing is wanted                 |
| [Ola Maps](https://maps.olakrutrim.com/pricing/details)                               | Indian maps, routing, places               | Free monthly allowance, figures disagree                                                    | SEARCH  | Alternative for in-app routing; needs a key      |
| [Mappls](https://about.mappls.com/api/)                                               | Same                                       | Pricing mostly on request; logo required                                                    | SEARCH  | Alternative                                      |

Directions link, ready to use (destination only, so the app sends no position):

```
https://www.google.com/maps/dir/?api=1&destination=17.0084,81.76695&travelmode=walking
```

The ghat coordinates are not surveyed (O7), so a directions button would send people to approximate
points. Verify the coordinates first, or label the button "approximate".

## Weather, warnings and river level

| Source                                                                                                                     | What it gives                                                                                   | Limits and terms                                                                            | Checked               | Verdict                                                            |
| -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------ |
| [MET Norway Locationforecast](https://api.met.no/doc/TermsOfService) (in use)                                              | Forecast                                                                                        | CC BY 4.0; identifying User-Agent; under 20 req/s; obey `Expires`; send `If-Modified-Since` | PAGE, LIVE            | Keep; see gap below                                                |
| [NDMA SACHET](https://sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml)                                             | CAP disaster and weather alerts as RSS                                                          | No key. The feed's `copyright` element says "public domain"; no other terms found           | LIVE                  | **Add**                                                            |
| [IMD API](https://api.imd.gov.in/public/api_reference.html)                                                                | City forecast, district nowcast and warnings, rainfall, sunrise/sunset, basin rainfall forecast | Account registration; terms, limits and any IP allow-listing not readable                   | PAGE (endpoints only) | Apply early: approval time unknown                                 |
| [Open-Meteo](https://open-meteo.com/en/terms)                                                                              | Forecast, no key                                                                                | Free API is **non-commercial only**, under 10,000/day                                       | SEARCH                | Not for this app unless paid (sponsors planned)                    |
| [CWC hourly river level](https://nwdp.nwic.gov.in/dataset/river-water-level-telemetry-hourly-central-water-commission-cwc) | Godavari station water levels, "CSV, API"                                                       | Dataset licence and API method not shown on the page                                        | PAGE                  | Investigate; do not show until freshness and licence are confirmed |

**SACHET details (observed 2026-11-29):** `200`, 75 KB, covers all of India. Each item has `title`
(the alert text, often in the regional language), `author` (issuing agency), `pubDate`, `guid` and a
`link` to the CAP XML; `description` is empty and there is no expiry in the item. 33 items were from
"Andhra Pradesh SDMA", largely the same repeated Telugu lightning warning. So an adapter must filter
by state or district, remove duplicates, show the issue time, read the CAP file for expiry and area,
and drop old alerts. Showing an official alert in an independent app needs a clear source label and
an owner decision (no implied official status).

**MET gap (closed in the code on 2026-11-30, not deployed):** `src/routes/weather.ts` caches for 3 hours but does not send `If-Modified-Since`, which
the terms ask for. Also confirm the credit shown includes the licence link CC BY 4.0 requires.

## News

| Source                                                                                           | Limits and terms                                          | Checked                                     | Verdict                                            |
| ------------------------------------------------------------------------------------------------ | --------------------------------------------------------- | ------------------------------------------- | -------------------------------------------------- |
| Publisher RSS: The Hindu, Telangana Today, Siasat (in use)                                       | Each publisher's reuse terms unchecked (OQ-037)           | LIVE (43, 23 and 75 KB, all `200`)          | Keep; owner to check terms                         |
| [PIB RSS](https://www.pib.gov.in/ViewRss.aspx)                                                   | Government releases                                       | NOT FOUND: page answered `403` to the agent | Owner to open in a browser                         |
| District site [eastgodavari.ap.gov.in](https://eastgodavari.ap.gov.in/godavari-pushkaralu-2027/) | Official notices; no feed checked                         | Not checked                                 | Best official source; ask for a feed or permission |
| [GDELT DOC API](https://blog.gdeltproject.org/gdelt-doc-2-0-api-debuts/)                         | Free with citation; about 1 request per 5 s; no guarantee | SEARCH                                      | Optional discovery tool for staff                  |
| [NewsAPI.org](https://newsapi.org/pricing)                                                       | Free tier is for development only                         | SEARCH                                      | No                                                 |
| [GNews](https://gnews.io/)                                                                       | Free tier non-commercial, delayed 12 hours                | SEARCH                                      | No                                                 |

The live feed on 2026-11-29 led with an item from 2026-11-23 and the next was from August. Telugu
news sources would add more than another English one.

## Travel: buses, trains, flights, fares

| Source                                                                                                                         | What it gives                                                                            | Limits and terms                                                              | Checked                    | Verdict                                                |
| ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | -------------------------- | ------------------------------------------------------ |
| [APSRTC booking](https://www.apsrtconline.in/)                                                                                 | Official booking and fares on site                                                       | No public API found                                                           | NOT FOUND                  | Link out                                               |
| [reclaimchennai India_GTFS](https://github.com/reclaimchennai/India_GTFS)                                                      | APSRTC static GTFS (5,095 routes, valid 2026-11-01 to 2027-10-31) and realtime positions | **No licence, no APSRTC authorisation stated**                                | PAGE                       | Do not publish; useful to show APSRTC what is possible |
| [Mobility Database APSRTC](https://mobilitydatabase.org/feeds/gtfs/mdb-3050)                                                   | Another community GTFS, window ended 2026-09-30                                          | Unstated                                                                      | SEARCH                     | No                                                     |
| [data.gov.in rail timetable](https://www.data.gov.in/catalog/indian-railways-train-time-table)                                 | Static CSV, last updated about 2018, no API                                              | NDSAP / GODL to confirm per dataset                                           | SEARCH                     | No: stale                                              |
| IRCTC / CRIS / NTES                                                                                                            | Booking, running status                                                                  | No official public developer API found; vendor "authorised" claims unverified | NOT FOUND                  | Link out                                               |
| Unofficial rail APIs (RapidAPI listings, RailRadar, RailCore)                                                                  | Schedules, status                                                                        | State they are not affiliated with Indian Railways                            | SEARCH                     | No: accuracy and rights risk                           |
| [AeroDataBox](https://aerodatabox.com), [aviationstack](https://aviationstack.com/pricing), [OAG](https://developers.oag.com/) | Flight schedules and status                                                              | Small free tiers, often non-commercial; paid for commercial use               | SEARCH                     | Not worth it for one small airport                     |
| [AAI](https://www.aai.aero/)                                                                                                   | Rajahmundry airport information                                                          | Site link only                                                                | In repo (owner to confirm) | Link out                                               |

Fares: no licensable source for bus, train or flight fares was found. Showing stale fares to
pilgrims is a real harm, so keep fares on the operators' own sites.

**What to ask for (event special services are what matters, and no API will have them early):**
APSRTC (special buses, temporary bus stands, shuttle routes), South Central Railway (special trains,
platform and crowd arrangements), Rajahmundry airport (extra flights), the district administration
(parking, road closures). Publish what they supply through the existing content workflow
(`travel` kind), with source and "as of" time. This fills the three "to be confirmed" lines on the
Travel screen without any API.

## Rules for any new source

1. The Worker fetches it; the browser never does (CSP stays `connect-src 'self'`).
2. No user input and no user position in the upstream request (ADR 0004).
3. Cache the parsed answer, show the publisher and the time, and fail to "unavailable".
4. Behind a flag, off until the terms are recorded in `docs/legal/licence-register.md`.

## Suggested order

1. Ask APSRTC, SCR, IMD and the district for access (longest waits, no code).
2. SACHET alerts adapter (about the size of `weather.ts`, plus tests and te/hi labels).
3. Directions links, after ghat coordinates are verified.
4. MET `If-Modified-Since`.
5. River level, only if the portal's API and licence check out.
