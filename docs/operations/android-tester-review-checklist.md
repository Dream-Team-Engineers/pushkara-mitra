# Android tester build: checks that need a person (phone, native readers, owner)

Status of every item: NOT DONE unless a date and name are filled in. Engineering checks (`npm run gate`, CI, debug APK build) have passed; none of the items below has been run by the agent.
Build: GitHub Actions workflow "Android debug APK" (artifact `pushkara-mitra-debug-apk`). Talks to the staging Worker. Debug key only, not for any store.

## A. On a real Android phone (install the debug APK)

| #   | Check                                   | Expected                                                                                                                     | Result / date / who |
| --- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| A1  | Install by sideloading; open the app    | Opens to the splash then Home; no crash                                                                                      |                     |
| A2  | Map tab                                 | Base map draws (tiles, labels, ghat markers). If blank: PMTiles range requests failed in the app (OQ-086 (2))                |                     |
| A3  | Map with aeroplane mode on              | Map still draws from bundled files                                                                                           |                     |
| A4  | Home, Menu, search                      | No Updates tab or entry (flag off); no Conditions strip                                                                      |                     |
| A5  | Helplines screen                        | Only 100, 101, 112, 1098, 108, 1800-425-3077, 1073, 011-24363260, 181, 1363, all "verified"; tap-to-dial works               |                     |
| A6  | Weather card (Home and Weather page)    | Shows the unverified note and MET Norway credit; values load                                                                 |                     |
| A7  | Panchang card                           | Shows the "Approximate: not checked against an official almanac" note                                                        |                     |
| A8  | Advertise tab                           | Expected-audience strip with three cards; strip and banner samples under each section; note that figures are not a guarantee |                     |
| A9  | Travel and Stays                        | Travel shows "Awaiting Official Announcement"; Stays cards open Google Maps; operator cards show source badges               |                     |
| A10 | Group screen                            | No green tile; sign-in is not possible in this build (expected, OQ-086 (1))                                                  |                     |
| A11 | Language switch Telugu, Hindi, English  | All screens switch; no missing text or squares; text readable at large font size                                             |                     |
| A12 | Back button, rotate, kill and reopen    | No crash or blank screen                                                                                                     |                     |
| A13 | Android settings, app info, permissions | Only Internet; no location, camera or contacts permission                                                                    |                     |
| A14 | Low-end phone and slow network          | Screens load in a usable time; nothing hangs                                                                                 |                     |

## B. Native-reader review (GKM Raju or another native reader)

| #   | Text                                                                                                 | Where                | Result |
| --- | ---------------------------------------------------------------------------------------------------- | -------------------- | ------ |
| B1  | Panchang "Approximate" note (te, hi)                                                                 | OQ-083               |        |
| B2  | Advertise audience and sample strings, 12 keys `advertise.audience.*`, `advertise.sample.*` (te, hi) | OQ-085               |        |
| B3  | Weather note `weather.page.unverified` (te, hi)                                                      | OQ-055 / this change |        |
| B4  | Earlier unreviewed strings: `fg.*` (OQ-070), OQ-078, OQ-079                                          |                      |        |
| B5  | Partner notification wording (te, hi)                                                                | OQ-048               |        |

## C. Owner decisions

| #   | Decision                                                                                                                                                | Ref                            |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| C1  | Where the 6:45 PM Godavari Harathi note appears, now that the Updates tab is hidden (suggest: a card on Home)                                           | OQ-081, OQ-083                 |
| C2  | Official event dates: the district page shows 23 July to 3 August 2027, the Chief Minister's directive reports say 26 June 2027. Which may the app cite | OQ-055                         |
| C3  | Advertise figures (8-10 Cr+, 3-5M+, 2-3 months): their source, and that they are estimates                                                              | OQ-085                         |
| C4  | Google Cloud: Android OAuth client for `in.pushkaramitra.app`, fixed debug keystore as a GitHub secret, sign-in plugin approval                         | OQ-086 (1a)                    |
| C5  | Launcher icon and splash: supply rights-cleared artwork                                                                                                 | OQ-086 (6), OQ-052             |
| C6  | Rights and source of design pictures                                                                                                                    | OQ-068, OQ-072, OQ-073, OQ-074 |
| C7  | iOS: Mac, Apple developer account, bundle ID                                                                                                            | OQ-082                         |
| C8  | Release signing key and Play Console account                                                                                                            | OQ-082                         |
| C9  | Push notifications and live location for the app (Firebase, data-safety declaration)                                                                    | OQ-086 (3)(4)                  |

## D. Data and legal checks (counsel or owner)

| #   | Check                                                                              | Ref                    |
| --- | ---------------------------------------------------------------------------------- | ---------------------- |
| D1  | Helpline numbers re-checked on the last day before the event, ideally by calling   | OQ-084                 |
| D2  | Ghat coordinates (N2) checked on the ground                                        |                        |
| D3  | Stay and Travel data (OpenStreetMap, ODbL) reviewed                                | OQ-054, OQ-077, OQ-080 |
| D4  | Weather terms: MET Norway user-agent contact and credit                            | OQ-049                 |
| D5  | 18+ self-declaration, group retention, DPDP wording                                | OQ-061, OQ-066         |
| D6  | Counsel sign-off. None has been given; engineering readiness is not legal sign-off |                        |
