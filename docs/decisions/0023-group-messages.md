# 0023. Group messages shown in Notifications

Status: **Built for staging, not deployed.** The owner asked for it to be built as planned (2026-12-08). Not approved for production. Counsel review is pending (OQ-071, OQ-024).
Date: 2026-12-08

## Context

The Safety notices screen has a Notifications section that the owner wants to use for messages from the pilgrim's group (owner direction 2026-12-08). Today there is nothing to show: My Group ([ADR 0017](0017-group-v1.md)) has a join code, a member list and optional live location, and its Chat button says "Not available yet".

The need is practical. In a crowd, a family member wants to say "come here" or "I am safe" and have the others see it.

## Decision

1. **Ready-made messages only, no typing.** A member picks one of a short list, shown to each reader in that reader's own language:

   | Kind    | English text              | Place                  |
   | ------- | ------------------------- | ---------------------- |
   | `safe`  | I am safe                 | none                   |
   | `where` | Where are you?            | none                   |
   | `wait`  | Please wait for me        | none                   |
   | `meet`  | Let us meet at this ghat  | one ghat from the list |
   | `lost`  | I am lost. Please call me | optional ghat          |

   No free text, photos or voice. This keeps the rule that no table holds free text, and needs no moderation of what people write. `lost` is a message to the group only: it is not SOS and the screen must say so, with the 112 number beside it.

2. **No coordinates, ever.** A message carries a kind and, at most, a ghat identifier chosen from the published list. It is never filled in from the device position. CLAUDE.md Hard Rule 1 and ADR 0004 are unchanged.

3. **Short life.** A message is deleted 24 hours after it is sent. It also goes when the sender leaves or is removed, when the group ends, and when the sender erases their account. A group keeps at most 50.

4. **Storage.** One D1 table, added by `migrations/0015_group_notice.sql`: `group_id`, `sender_ref` (pseudonym), `kind`, `ghat_id` (nullable), `created_at`, `expires_at`. The sender's first name is read from the membership row and not copied. Memory only (the live room) was rejected: anyone with the app closed would miss the message.

5. **Delivery in this version.** The app asks for new messages when Notifications or the Group screen opens, and every 60 seconds while it stays open. **There is no phone notification when the app is closed**, and the screen says so. Web Push, along the lines of [ADR 0020](0020-partner-nudge-push.md), is a later and separate decision.

6. **Routes.** `GET` and `POST /api/v1/groups/{id}/notices`, with the same sign-in, same-origin and membership checks as the other group routes, and the same answer for "not a member" and "no such group". Sending is limited to one message per 30 seconds and 20 per hour for each person.

7. **Kill switch.** `FLAG_GROUP_MESSAGES`, off unless exactly `enabled`. Staging only. Production keeps groups on but this flag off until the owner approves.

## Screens

- **Notifications** (on Safety notices): newest first, with sender's first name, message, ghat and time. Messages from all the person's groups, each labelled with the group name. Signed out, or in no group: the present empty card, linking to Groups. Offline: says messages cannot be checked; it must not read as "no messages".
- **Group**: the Chat tile becomes "Send message" and opens the list of five.

## Build order

1. Server: migration, repository, routes, flag, expiry in the daily sweep. Tests for membership, limits, expiry, erasure, and a schema test showing no free-text or coordinate column.
2. App: client, send sheet, Notifications list, strings in Telugu, Hindi and English (native review needed).
3. Records: data inventory (DI-28), consent register, privacy notice text, threat model.
4. Staging release, then a two-phone trial. Production only on the owner's go.

## Threats

| Threat                                       | Mitigation                                                      |
| -------------------------------------------- | --------------------------------------------------------------- |
| A stranger with a leaked code reads or sends | Owner removes and blocks the member; their messages are deleted |
| Flooding a family's screen                   | Per-person limit and the 50-message cap                         |
| Harassment                                   | Fixed wording only                                              |
| "I am lost" mistaken for emergency help      | Plain "this does not call for help" line with 112               |
| Message seen too late                        | Time shown on each; screen says the phone will not ring         |

## Open questions

1. Are the five messages the right ones, and is typing really not needed?
2. Is opening the app enough, or must the phone alert people when it is closed? The second needs push, a further consent and more work.
3. Does sending need its own recorded agreement, and what applies to members under 18? Counsel (OQ-071, OQ-030).

## Rejected

**Free-text chat.** It stores what people write, which brings moderation, reporting and takedown handling and may change the app's standing under the intermediary rules (legal register LR-05, NEEDS REVIEW). WhatsApp already does this, and the Group screen can share the code there.

## As built (2026-12-08)

- A database trigger deletes a person's messages with their membership row, so leave, removal, erasure and group end need no extra step. Repository code counts removed memberships with `RETURNING`, because D1's change count includes what a trigger deletes.
- Expired messages are never returned, and the 15-minute schedule deletes them.
- A person can be in one group at a time, so Notifications shows that group.
- The 112 number beside "I am lost" opens the Emergency screen; dialling stays on that screen.
- Before any deploy with the flag on, apply migration 0015 to that database.
