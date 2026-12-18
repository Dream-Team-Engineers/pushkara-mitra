# Idea review: chat rooms in the Group area (text only, 25 people, one room at a time)

Status: **Idea review only. Nothing built, no ADR accepted.** Date: 2026-12-18. Not legal advice. Legal points marked NEEDS REVIEW are for counsel (OQ-024). Costs and times are estimates, not measurements.

## 1. The idea

The Group area gets three parts:

1. **Private group** (exists, ADR 0017): family or party, join code, up to 10 people, optional live location, ready-made messages (ADR 0023).
2. **Public rooms** (new): a list of open rooms, each capped at 25. A person is in **one room at a time**.
3. **Chat** (new): text only inside the room, no images, audio or video. Used to find company for travel, car pooling and stay pooling, and to show interest in joining.

## 2. How it differs from what exists

ADR 0023 deliberately allowed **no free text**: "no table holds free text, and needs no moderation of what people write". Public rooms with typed text remove that protection. Every risk below comes from that one change. Rooms also bring in **strangers**; today every group is people who already know each other.

## 3. Three ways to build it

| Option                      | What people can do                                                                                                                                                  | Moderation need | Fit to the idea          |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | ------------------------ |
| A. Free chat                | Type anything (text only)                                                                                                                                           | Very high       | Full                     |
| B. Interest board           | Structured post (travel, car pool, stay; ghat; date window; seats), "I am interested" button, ready-made replies. No typing                                         | Low             | Partial: no conversation |
| **C. Hybrid (recommended)** | B plus a short typed line (140 characters) in the room; links, phone numbers and long digit strings blocked; typing allowed only after the person has joined a room | Medium to high  | Good                     |

## 4. Ratings (1 = easy / low risk, 5 = hard / high risk). Estimates.

| Area                                                                        | A. Free chat | B. Interest board | C. Hybrid |
| --------------------------------------------------------------------------- | ------------ | ----------------- | --------- |
| User value for the stated purpose                                           | 5            | 3                 | 4         |
| Design difficulty (screens, empty and full rooms, language, low-end phones) | 4            | 2                 | 3         |
| Backend difficulty (real-time, caps, one-room rule)                         | 4            | 2                 | 3         |
| Database need                                                               | 3            | 2                 | 3         |
| DPDP risk                                                                   | 5            | 3                 | 4         |
| Other legal risk (IT Rules, carpooling, safety)                             | 5            | 3                 | 4         |
| Moderation and monitoring load                                              | 5            | 2                 | 4         |
| Latency sensitivity                                                         | 3            | 1                 | 3         |
| Abuse and safety risk                                                       | 5            | 3                 | 4         |
| Build time (see section 10)                                                 | 4            | 2                 | 3         |

## 5. Design

- **Screens.** Group area becomes three segments: My group, Rooms, and (once in a room) Chat. Rooms list shows name, theme (Travel, Car pool, Stay), ghat or route, date window, language and "n/25". Full rooms are shown but cannot be joined. A visible "Leave room" button, a Report button on every message, and a standing safety line ("Do not share phone numbers, money or documents here. Meet in public places.").
- **Names.** Use an automatic handle per room (for example "Pilgrim 47"), not the Google name. A first name shown to strangers is personal data the person has not agreed to share with strangers. Same idea as the per-group handle in ADR 0017.
- **One room at a time.** Server rule: one membership row per person; joining a second room first leaves the first.
- **Hand-off to private group.** The useful flow for car pooling and stays: in a room, people who agree to travel together are invited into a **private group** (existing code and 10-person cap). Coordination, and live location if they choose, stay there. Rooms are for finding each other, not for sharing contact details or location.
- **Rooms.** System-made, not user-made, to avoid spam rooms: one set per theme, ghat and day window, with new rooms opened automatically when others reach 25. "Join any room" picks the least-full matching room.
- **Languages.** Telugu, Hindi, English UI. Typed text will be in all three and in Telugu typed in English letters. Room language label is a hint, not a filter.
- **Offline.** A chat needs the network. Say so plainly; never show a stale room as live.

## 6. Technical design (fits the approved architecture, no new infrastructure)

- **One Durable Object per room** (like `GroupLocation`), using the WebSocket Hibernation API. The room object is the single source of truth for who is in and the 25 cap, so two phones cannot both take the last seat.
- **D1** for: room directory (id, theme, ghat, date window, language, state, approximate member count), the one-room membership rule (unique person reference), reports, mutes and bans (pseudonyms only).
- **Messages** held in the room object's storage with a short life (suggest 24 hours, deleted by an alarm; also gone when the room closes or the sender leaves or erases their account). Not in D1, not in logs. A "last 50 messages" window for people who join late. Hard Rule 1 (no location) is unchanged: no coordinates exist in rooms.
- **Fallback.** If the WebSocket fails (crowd congestion), poll over HTTP every few seconds, as ADR 0023 does every 60 seconds.
- **Limits.** 140 characters, one message per 3 seconds per person, 20 per minute per room, 25 connections per room, same-origin and sign-in checks as other group routes. Kill switches: global `FLAG_CHAT_ROOMS`, per-room "read-only" and "closed".
- **Directory is the hot spot**, not the rooms. Rooms scale by adding objects. A single directory object would be a bottleneck; use D1 plus approximate counts and let the room object refuse a full join.
- **Dependency:** sign-in. The Android app cannot sign in yet (OQ-086 (1)), so rooms would not work in the tester app until native sign-in is built.

## 7. Latency

- Fan-out is small (at most 24 recipients), so server work per message is tiny. The delay people feel will be the mobile network in a crowd, not the Worker.
- A Durable Object lives in one place. For people in Andhra Pradesh the extra hop is expected to be tens of milliseconds, but this is **unmeasured**: test from real phones on congested 3G or 4G in Rajamahendravaram before relying on it.
- Aim: a message reaches the others in under 2 seconds for 95 percent of sends on a poor network, with polling as backup. To be tested, not assumed.
- Cost to the page budget: chat code must be lazy-loaded so the first-visit budget (300 KB, now about 280 KB) is not exceeded.

## 8. Cost (estimate; check current pricing before relying)

Cloudflare bills incoming WebSocket messages at a ratio of 20 to 1 as requests, and charges duration only while an object is awake, not while a hibernating object waits for messages (Cloudflare Durable Objects pricing page, read 2026-12-18; figures at that date: $0.15 per million requests beyond the first million, $12.50 per million GB-s). Rough model: 100,000 people in rooms at once, one message a minute each, four hours a day, is about 24 million incoming messages a day, about 1.2 million billed requests a day, a few dollars a day before duration. So **infrastructure cost is small; moderation staff time is the real cost.**

## 9. Legal, DPDP and safety (all NEEDS REVIEW by counsel)

**DPDP Act 2023 and Rules 2025.** Rules were notified 14 November 2025; the main duties (notice, consent, security, breach, children, erasure, Data Principal rights) start about 13 to 14 May 2027, which is **before** the event. So chat must meet them at launch, not later.

- Chat text and the handle linked to a sign-in are personal data. Needs a standalone notice and purpose-specific agreement for rooms, separate from sign-in and from group location (consent register, data inventory new entries, DPIA update).
- **Children.** Rule 10 needs verifiable parental consent for people under 18. The app relies on an 18+ self-declaration whose adequacy is unresolved (OQ-061, OQ-030). Strangers chatting makes this the sharpest risk: recommend rooms are **18+ only** and counsel decides the age check before any public room opens.
- Retention: 24-hour deletion is the data-minimising choice. A reported message needs a defined, short evidence copy (who may see it, how long). Counsel to set.
- Breach: Board and affected-person notification procedure applies (ADR 0021, breach-response runbook).
- Erasure and withdrawal must remove the person's messages and room membership; test it.

**IT Act intermediary rules (IT Rules 2021).** An app where users post to each other is likely an intermediary. Safe harbour depends on due diligence. Obligations reported by PRS and PIB include: published rules on what may not be posted, a Grievance Officer who acknowledges within 24 hours and resolves within 15 days, takedown within 36 hours of a court or government order, and removal within 24 hours of complaints about intimate images (not relevant to text only, but the process must exist). **Threshold to watch:** a "significant social media intermediary" has 50 lakh (5 million) registered users and then needs a Chief Compliance Officer, nodal contact and resident grievance officer. The Advertise tab states 3-5M+ app users (OQ-085). Registered users are not the same as installs, but counsel should confirm which side of the line the app plans to sit on and avoid a figure that implies the top of it.

**Car pooling.** Reported as a grey area under the Motor Vehicles Act 1988: private vehicles may not be used for hire or reward without a permit; cost-sharing is not explicitly regulated (Business Standard, ThePrint). Rules to build in: no payments, prices or fees in the app; wording limited to sharing actual costs; a notice that the app is not a transport service and does not check drivers or vehicles; the app never takes a cut. Counsel to confirm for Andhra Pradesh and Telangana.

**Stay pooling.** No payments, no hotel or host listings in rooms (separate rules: consumer law, and OQ-077, OQ-080 for the Stays tab). Warn about advance-payment scams.

**Public safety.** Strangers arranging lifts or rooms in a crowded pilgrimage, with women, elderly people and families: risk of harassment, fraud, trafficking and stalking. Add to the threat model: stalking through a room, impersonation, fake "official" voices (never allow claims of being police or the government), panic or rumour during a crowd emergency. Rooms must not carry safety instructions, and the screen shows 112 and the verified helplines.

**Other.** Government-identity rule (no implied official status). Missing-person posts stay banned from rooms (separate review, Master Instructions section 10). Law-enforcement requests: decide the route and record it.

## 10. Control and monitoring

- Reporting: a Report button on every message and room; three reports from different people auto-mute the message pending review; repeat offenders are banned (pseudonym based).
- Filters: block links, phone numbers and long digit strings (including spaced digits), a Telugu, Hindi and English word list, and the evasions people use (Telugu in English letters). Filters reduce, never remove, abuse.
- Admin tools: extend the admin dashboard (ADR 0018): reported messages queue, mute, ban, close room, global switch. Admin actions logged.
- **Staffing:** someone must read reports during the event, in Telugu and Hindi, quickly (the 24-hour grievance acknowledgement is the floor). Decide who, which hours, and escalation to police.
- Metrics without content: counts of rooms, members, messages, reports and bans only. No message text in logs or analytics.
- Automatic AI moderation (sending text to a model) is possible but adds a processor and cross-border questions. Not recommended for the first version.

## 11. Time and resources (estimates for one developer working with an AI assistant; calendar time depends on counsel and reviewers)

| Stage                                   | Contents                                                                                                                                      | Engineering                                                         | Others                                                          |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------- |
| 0. Decide and clear                     | Choose option; counsel questions in section 12; grievance officer named; staffing plan                                                        | 2 to 3 days (ADR, threat model, DPIA, data inventory, consent text) | Counsel: weeks. Native review of new text                       |
| 1. Interest board (Option B) in staging | Room directory, join/leave, one-room rule, structured posts, ready-made replies, reports, kill switches, tests                                | 8 to 12 days                                                        | Two-phone and small-group trial                                 |
| 2. Typed line (Option C)                | Room object, 140-character text, filters, report and mute tools, admin queue, fallback polling, lazy loading, accessibility, te/hi/en strings | 15 to 22 days                                                       | Moderators; load test; low-end phone and congested-network test |
| 3. Hardening                            | Erasure and withdrawal tests, breach drill, security test, abuse-case tests, evidence for compliance register                                 | 5 to 8 days                                                         | Independent security test; counsel sign-off                     |

Total engineering for C: roughly 30 to 45 working days, about 6 to 9 calendar weeks of one developer, plus counsel and field trial time. The event is about six months away (26 June 2027 per the Chief Minister directive reports; the district page shows 23 July, OQ-055), so a decision before January keeps a safe margin. If the 5-million-user threshold or counsel's view on strangers and minors goes badly, Option B alone is still releasable.

## 12. Questions for the owner and counsel

1. Which option (A, B or C)? Recommendation: B first, then C only if counsel and staffing are in place.
2. Public rooms 18+ only, with what age check (OQ-061)?
3. Is the app an intermediary with a grievance officer, and who is named? Which side of the 50 lakh registered-user line does the plan sit on?
4. Car pooling and stay pooling wording; no money in the app; confirm for Andhra Pradesh and Telangana.
5. Message retention (24 hours) and the evidence copy for reports; law-enforcement request route.
6. Who moderates, in which languages and hours, during 26 June to 7 July 2027 (or the confirmed dates)?
7. Should room members be shown first names, or only handles (recommended: handles)?
8. Native Google sign-in (OQ-086 (1a)) is a prerequisite for the Android app.

## 13. Owner decisions (2026-12-18)

1. **Option C** (interest board plus a 140-character typed line), not B first. The typed line still stays behind a switch until counsel answers questions 2 to 5 and the moderation plan is confirmed.
2. **18+ only.** The age check is still open (OQ-061); NEEDS REVIEW by counsel.
3. **Moderator: GKM Raju.** Open: one person cannot cover a 12-day event around the clock, so a backup moderator, hours and escalation are still to be named.
4. **First names shown, with no option to edit the name.** The name comes from the person's Google sign-in. This replaces the recommendation to show handles only. Consequences to handle: strangers see a real first name, so the room notice and agreement must say so; there is no way to hide it other than not joining or leaving the room; the existing 20-character first-name rule applies; a person who changes their Google name gets the new one on next sign-in. NEEDS REVIEW by counsel (DPDP notice and purpose, stalking and impersonation in the threat model).

## 14. Recommendation

The idea is **technically feasible on the current architecture** (Durable Object per room, D1 directory, no new vendors) and cheap to run. It is **hard on safety, legal and moderation**, not on code. Build **Option B first** (interest board and a 25-person room with ready-made replies and hand-off to the private group), keep the **typed line behind a switch** until counsel answers questions 2 to 5 and moderators are named. Do not open public rooms to anyone under 18, and keep location out of rooms entirely.
