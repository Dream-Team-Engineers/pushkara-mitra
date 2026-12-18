# 0025. Chat rooms in the Group area

Status: **Proposed. Directory and one-room rule built for staging behind `FLAG_CHAT_ROOMS`; typed text is NOT built.** Not approved for production. Counsel review pending (OQ-087, OQ-024).
Date: 2026-12-18
Related: [idea review](../research/CHAT_ROOMS_IDEA_REVIEW.md), [ADR 0017](0017-group-v1.md), [ADR 0023](0023-group-messages.md), [ADR 0006](0006-children-and-dependents.md), [ADR 0021](0021-data-minimisation-and-dpdp-posture.md).

## Context

The owner asked (2026-12-18) for public rooms of at most 25 people where pilgrims who do not know each other can find company for travel, car pooling and stay pooling, in addition to the private group. Decisions recorded in OQ-087: Option C (interest board plus a 140-character typed line), 18+ only, GKM Raju as moderator, first names shown with no name editing. ADR 0023 deliberately had no free text; rooms change that, so this ADR builds the directory first and holds the typed line back.

## Decision

1. **Rooms are named from keys, never typed text.** A room is `theme` (travel, carpool, stay) + `anchor` + running number. The anchor is one of: the event (`godavari-pushkaralu-2027`), a published ghat, or a place the pilgrim travels from (a fixed list, `src/content/roomPlaces.ts`). The app builds the name in the person's language, for example "Car pool · Hyderabad · 2" or "Stay · Pushkar Ghat · 1" or "Travel · Godavari Pushkaralu 2027 · 1". Rooms are made by the system when every room for that theme and anchor is full; people cannot create or rename rooms. No date window is in the name until the official dates are confirmed (OQ-055).
2. **One room at a time, 25 at most.** `chat_room_member.subject_ref` is the primary key, so a person is in one room. The cap is inside the insert statement, so two people cannot both take the last place. A second join is refused with `ALREADY_IN_ROOM` until the person leaves. The lowest-numbered room with space is filled first; an empty room is deleted.
3. **Agreement first.** Joining needs the person's latest consent record for purpose `rooms`, notice `room-1`, to be a grant (new purpose; consent register CON-10). Withdrawing stops new joins. Sign-in already requires the 18+ declaration (OQ-061); whether that is enough for public rooms is a counsel question.
4. **First names are shown, not editable.** The first name comes from the Google sign-in (first word, at most 20 characters), as in groups (ADR 0017). The notice must say strangers see it. A person's only control is to leave the room or not join.
5. **Places end by themselves.** A room place lasts 3 days (`ROOM_MEMBERSHIP_SECONDS`, NEEDS REVIEW), is removed when the person leaves or erases their account, and by the scheduled purge.
6. **Directory only in this version.** `GET /api/v1/rooms`, `POST /api/v1/rooms/join`, `POST /api/v1/rooms/leave`. No message text, no position, no contact detail is stored or sent. The typed line (140 characters; links, phone numbers and long digit strings blocked) is a later change and needs counsel's answers and a moderation plan first.
7. **Switches.** `FLAG_CHAT_ROOMS` and `FLAG_GROUPS` must both be exactly `enabled`. Staging only. The app screen and its build flag `VITE_CHAT_ROOMS` (staging only) are not built yet.
8. **Share code (owner request 2026-12-18).** Every room has a unique code, "R" and seven characters (31-letter alphabet without I, L, O, 0, 1), made when the room is created and kept until the room is deleted. Only members are shown it (`mine.code`); the public directory never includes it. `POST /api/v1/rooms/join` with `{ "code": ... }` puts a person in exactly that room, with the same agreement, one-room and 25 rules (`ROOM_FULL` when it is full). Wrong and badly formed codes get the same answer (`INVALID_CODE`) and the usual per-IP limiter applies. A person who leaves loses nothing but their place; a friend who has the code can still use it while the room exists. The app will offer "Share room details" next to the code: a message with the room name in the person's language, the code and how to join. The message holds no names of members and no position.
9. **Not decided here:** the final places list (sample, OQ-087), moderators' hours and backup, report and evidence-copy rules, intermediary and grievance-officer duties, native sign-in for the Android app.

## Data

Migration `0019_chat_rooms.sql`: tables `chat_room` and `chat_room_member`; `consent_ledger` rebuilt only to add purpose `rooms` (reviewed rebuild, as in 0010). Data inventory DI-30, consent register CON-10.

## Threat model (summary)

| Threat                                               | Mitigation in this build                                                                               | Still open                                  |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------- |
| A stranger uses a room to find or follow a person    | First name only; no location, no contact detail; no typed text yet; one room at a time; leave any time | Typed line, reports, bans (next stage)      |
| Fake rooms or spam rooms                             | Rooms are system-made from fixed keys; anchors are checked against fixed lists                         | List contents (OQ-087)                      |
| Name used to carry abuse or a phone number           | No typed room names; no typed text at all in this version                                              | Typed line filters                          |
| Flooding the directory                               | Sign-in, same-origin check, per-IP limiter, one room per person, cap of 25                             | Per-person join rate limit if abuse appears |
| Filling every room to block others                   | One room per person; places end in 3 days                                                              | Sign-in is the only identity (OQ-061)       |
| A child joins                                        | 18+ declaration at sign-in; rooms need a further agreement                                             | Counsel on age check (OQ-061, OQ-030)       |
| Impersonation (claiming to be police or an official) | Not possible without typed text                                                                        | Must be blocked in the typed line stage     |
| Data kept too long or after erasure                  | 3-day end, delete on leave and on erasure, empty room deleted; tested                                  | Retention period approval                   |
| Probing for who is in a room                         | The directory shows counts only, never names                                                           | Members list is not built                   |
| Race at the 25th place                               | Cap inside the insert; test with two simultaneous joins                                                | —                                           |

## Consequences

- Staging deploy applies migration 0019 before the Worker (existing pipeline). Production does not get it until the owner approves.
- Rooms do not work in the Android tester app until native sign-in exists (OQ-086).
- First names shown to strangers make the privacy notice and agreement wording a release blocker for production.

## Next steps

1. App screen: built 2026-12-18 (Rooms segment, share code, Share room details). Remaining: native review of te/hi strings by GKM Raju, device check, and a leave-room confirmation that matches the app's other dialogs.
2. Typed line stage: built for staging 2026-12-18 on the owner's instruction (see the amendment below); counsel has NOT signed off.

## Amendment 2026-12-18: typed chat, reports, lockouts

Owner decisions: no owners or leaders; people join and leave freely; messages are kept until the event ends and are deleted about a month later; a person reported by three different people is removed and sent to the admin screen, where staff continue the ban or revoke it.

- Flag `FLAG_CHAT_MESSAGES` (independent of the directory); migration 0020 (`chat_message`, `chat_report`, `chat_case`). Notice version `room-2` (purpose `rooms`) is required to join and to send; an older `room-1` agreement is refused.
- Messages: 300 characters, replies by message id, filter (links, phone numbers, word list, look-alike and repeated letters, Telugu and Hindi stems). A refusal never says why. One message every 3 seconds, 300 a day. Members read only the last 24 hours.
- Each person has a per-room pseudonymous `who` (SHA-256 of a fixed prefix, the room id and the account reference, first 12 hex). The account reference never reaches a client.
- Reports: one per (room, reporter, person); 10 a day per reporter; the reporter is never told how many reports a person has. Three distinct reporters within 24 hours remove the person from the room, lock them out of joining and sending for 24 hours and open a `chat_case`. Staff choose Continue ban (locked to banned) or Revoke on the admin Chat tab (same-origin form POST with a CSRF token; writes only in `src/db/adminChat.ts`).
- Retention: until `ROOM_MESSAGES_PURGE_AT` (event end plus about a month, between 1 day and 1 year ahead), otherwise 30 days after posting. The purge job runs from the scheduled handler. Erasure deletes a person's messages and reports; ban cases keep only the pseudonymous reference (OQ-088).
- Polling every 4 seconds (10 when idle) over D1 is enough at 25 people a room; a Durable Object WebSocket is a possible production upgrade.
- Not built, offered: pinned safety message with helplines, quick replies, seats counter, archiving empty rooms.
