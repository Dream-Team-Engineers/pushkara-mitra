# 0017. My Group for version 1

Status: Proposed. Built for staging only (owner scope decision 2026-11-21, OQ-021). Production stays off until the owner approves the release; counsel review of this design is recorded with the counsel details (OQ-024), still pending.
Date: 2026-11-21

## Context

The owner chose version 1 with Group, SOS and Pass. Group lets a family or party at the Pushkaralu see each other on the phone so nobody gets lost. Location is the most sensitive data the app could touch (ADR 0004, CLAUDE.md Hard Rule 1), and group sharing invites stalking and coercion. The backend routes for creating, joining and leaving groups already exist (ADR 0012, `src/routes/v1.ts`) and keep only opaque IDs in D1: no names, no coordinates.

## Decision

1. **Groups (D1, no location, no person names).** A signed-in person creates a group, optionally typing a group name (at most 16 letters or digits in any script, single spaces allowed; stored in `group_.name`, shown to members, cleared if the leader erases their account; owner decision 2026-11-23, data inventory DI-17), and gets an 8-character join code. **One code per group (owner decision 2026-11-23):** the code stays the same from creation until the group ends. It is derived from the group id with a server secret (HMAC-SHA-256), so it is never stored; D1 keeps only its hash, and every member is shown it again on the Group screen. A person can leave at any time; a group with nobody left is deleted; every group expires after 14 days (to be aligned with the event window, BF-08). Maximum 10 members, owner included, enforced by the server (the join is refused with `GROUP_FULL`). The owner can remove a member (`POST /api/v1/groups/{id}/remove` with the member's per-group handle); removal closes that person's live connection (close code 4002) and adds their pseudonym to `group_block` (migration 0005), so the unchanged code cannot bring them back. Members invite others with a **Share** button that opens the phone's share sheet (WhatsApp, SMS and others), with WhatsApp and Copy as the fallback when the browser has no share sheet.
2. **Live room (Durable Object memory only).** While the Group screen is open, the app holds a WebSocket to the group's `GroupLocation` object. The room keeps, for each connected member: a per-group handle (a hash of the group and the person's pseudonym, not linkable across groups), their first name from the sign-in (max 20 characters) and, only while they share, their latest position rounded to about 1 m with its accuracy. Nothing is written to storage, KV, D1, logs or error reports (ADR 0004 items 1 and 2 unchanged). Closing the screen or the app drops the member and their position. A position not refreshed for 2 minutes is no longer shown to anyone.
3. **Sharing needs a recorded agreement; after that it starts on when the screen opens (amended 2026-11-27, commit 9b52683).** The first time, sharing is off until the person ticks a consent line and switches it on. Once the agreement is recorded, sharing starts on when the Group or Map screen opens, the browser still asks for permission, and one tap switches it off (it then stays off until the screen is opened again). The agreement is recorded through `POST /api/v1/me/consents` (purpose `group`, notice version `group-1`). Positions are sent only while the switch is on and the screen is in the foreground; no background tracking exists. The person sees a clear "You are sharing" state and can stop with one tap.
4. **Who sees what.** Only current members of that group, while connected. Leaving the group closes the leaver's connection at once. There is no history, no "last seen", no replay and no export. Members who are sharing are also drawn on a small map inside the Group screen (when the regional map archive is on the site); the map gets positions from the same in-memory room state (added 2026-11-23). **Amended 2026-11-26 (owner request):** the Map tab joins the same live room while it is open, so members who share appear there too as pins labelled with their first name, with the member list and the share switch below the map. Positions still flow only while the Group or Map screen is open; leaving either screen stops sharing, and the consent wording says "Group or Map screen" (OQ-047).
5. **Member list with first names (amended 2026-11-26, owner request).** So that the Group and Map screens list everyone, not only members whose screen is open, each membership row keeps the member's first name from their Google sign-in (first word, at most 20 characters; `membership.display_name`, migration 0009, data inventory DI-24). It is refreshed from the session each time the person opens their group, is never typed or accepted from the request, is returned only to members of that group by `GET /api/v1/groups/{id}/members` (with the per-group handle, role and a "you" flag; never the pseudonym), and is deleted with the membership row (leave, removal, group end, erasure). This replaces "no person names" in item 1 for members' first names only. NEEDS REVIEW (OQ-047).
6. **Screen and roles (2026-11-23).** The Group screen shows a compact card first: the group name, the person's role (Group Owner for the owner, Member otherwise), the member count out of 10 and the number online, and the group code with a Share button. The live room labels the Group Owner in the member list (the Worker passes the role from D1).
7. **Kill switches.** Worker variables `FLAG_GROUPS` (groups) and `FLAG_GROUP_LOCATION` (live room) must each be exactly `enabled`; the frontend `myGroup` flag is on only in the staging build. Production has none of them.

## Amendment 2026-11-30: agreement enforced by the server, withdrawal, owner handover

Built in the working tree on the owner's request; not deployed. Wording NEEDS REVIEW.

1. The live room accepts a position only from a member whose latest `group` consent record for notice `group-1` is a grant (item 3 was enforced only by the screen). Members without one can still open the screen and see the group. Creating and joining a group do not need this agreement, which covers position sharing only.
2. A person can withdraw the agreement on the Group or Map screen. It records `withdrawn`, drops their position from open rooms at once, and ends the sharing-on-by-default behaviour until they agree again. Switching sharing off is unchanged.
3. When the Group Owner leaves or erases their account, the member who joined first becomes Group Owner. The Group screen says so before the owner confirms leaving.
4. The new strings `group.live.withdraw` and `group.live.leaveOwnerNote` need native Telugu and Hindi review (OQ-047).
5. Not decided here: any age rule for groups (OQ-030).

## Threat model (summary)

| Threat                                     | Mitigation in this build                                                                                                                  | Still open                                                        |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Stalker joins with a leaked code           | Code expires in 24 hours and after 20 uses; members see every name in the list; the owner removes a member and they are blocked           | Per-member approval; removing a member who never opens the screen |
| Coercion: someone forces a person to share | Recorded agreement first; visible "You are sharing" state; one-tap off; leave any time (default-on after agreement: counsel view, OQ-024) | Counsel view on under-18s (OQ-030)                                |
| Location kept or leaked by the server      | Memory only, no storage API (guard tests), no coordinates in logs, no history                                                             | Production plan choice (OQ-020/OQ-028)                            |
| Cross-group tracking                       | Per-group handles; IDs are pseudonyms                                                                                                     | —                                                                 |
| Abuse or flooding                          | Same-origin check, sign-in, membership check, rate limit, 200-byte messages, one update per 3 seconds, 20 connections per room            | —                                                                 |
| Children                                   | Same rules as sign-in consent (OQ-030)                                                                                                    | Counsel decision                                                  |

## Consequences

- Staging needs a D1 database bound as `DB` with the migrations applied before groups work; without it the routes answer 503 and the app says groups are unavailable.
- A Durable Object restart drops the room; the app reconnects and the person shares again (privacy-positive, ADR 0004 trade-off).
- The privacy notice must describe group sharing before production (OQ-029).

## Amendment 2026-12-03: group lifetime and replaceable join code

Built in the working tree; not deployed. Replaces the 14-day lifetime and the fixed code of 2026-11-23.

1. A new group lasts until 15 July 2027 00:00 IST, and never less than 14 days. Existing groups keep their old end date (OQ-061).
2. The Group Owner can replace the join code (`POST /api/v1/groups/{id}/newcode`); the old one stops working. Migration `0012_group_code_version.sql` must be applied before the Worker is deployed.
3. A code now allows 50 joins instead of 10,000. The 10-member limit is unchanged.
