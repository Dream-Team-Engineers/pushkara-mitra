# Questionnaire for counsel, to reach legal sign-off (prepared 2026-11-30)

Prepared by Claude Code (agent) for the owner to hand to an Indian technology and privacy lawyer. **It is a list of questions, not legal advice.** Citations to statutes, rules and dates are deliberately left for counsel to supply; the agent has not verified any. Each answer should be recorded by the owner in OQ-024 and the linked question, then the agent updates [release-readiness](../operations/release-readiness.md).

## Part A: facts to give counsel (one page)

- **Who:** Krishna Murthy Raju G, an individual, sole maintainer; contact on the About page; data fiduciary, grievance contact and authority-request contact (OQ-005, OQ-023).
- **What the app is:** an independent, unofficial information app for pilgrims at the Godavari Pushkaralu (event ends 7 July 2027). Telugu, English, Hindi. Not a government service.
- **Live today (production, pushkaramitra.app):** information screens, map, weather (MET Norway), Google sign-in, groups (create, join, rename, member first names), volunteers and partners with phone notifications, Contact us (a mail link only), Advertise (an email, no prices).
- **Wanted next:** live location sharing in groups, device location on the map, anonymous app-open counters.
- **Not built, off:** SOS dispatch, photo upload, missing persons, payments, donations, pilgrim pass.
- **Data held** (see `docs/compliance/data-inventory.md`): Google name and email, consent records, group name, join code hash, member first names, partner name, email, phone-notification address, favourites and preferences kept on the device. Location: memory only, never stored. Hosting: Cloudflare (Workers, D1 in Asia-Pacific, Durable Objects); no India residency guarantee (OQ-026). Other recipients: Google (sign-in), browser push services (Google, Apple, Mozilla), MET Norway (a server request with no user data), Cloudflare.
- **Retention:** groups deleted when ended (daily sweep); partner data deleted 14 July 2028; rejected applicants after 30 days; Contact us emails deleted yearly by the owner; users can delete their account in the app.
- **Documents to attach:** privacy notice draft (`docs/legal/privacy-notice-consolidated-draft.md`), te/hi wording drafts, consent register, data inventory, DPIA draft, ADR 0004, 0006, 0017, 0019, 0020, disclaimer text, trademark and asset registers, [security test 2026-11-30](../operations/security-test-2026-11-30.md).

## Part B: questions by gate

### Gate 1: DPDP position and notices

1. Is the owner, as an individual, a data fiduciary for this service? Any registration, appointment or threshold duty (for example "significant data fiduciary", grievance officer publication) that applies?
2. Is one consolidated English privacy notice, plus Telugu and Hindi versions, sufficient? What must it contain that the draft lacks? Does it have to be shown before sign-in, and must the languages match the consent screen?
3. Is the in-app consent wording valid for adult consent? Must consent be granular per purpose (account, group, partner, location, push, Contact us)?
4. Must consent version move from `group-1` to `group-2` and `partner-1` to `partner-2` for the wording changes (OQ-046, OQ-047)? Must existing consents be re-collected?
5. Are the retention periods acceptable: group data on end; partner data until 14 July 2028; consent records (how long, and why)?
6. D1 in Asia-Pacific without an India guarantee: is disclosure enough, or is a different host or region required? Same for the browser push services and MET Norway request (OQ-026, OQ-048, OQ-049).
7. Is the account deletion path (in-app, daily sweep, Time Travel backups up to 7 days on the free plan, OQ-027) adequate? What must be said about backups?
8. What must be done for a data subject's access, correction and grievance requests, and in what time? Is the mailbox process (dreamteamtech address) enough?
9. Breach notification: duties to the Board and to affected people; what the owner must prepare beyond `docs/operations/breach-response.md`.

### Gate 2: children and location

10. Sign-in includes an under-18 path: how must verifiable parental consent be obtained, or should under-18s be blocked from sign-in and groups? (OQ-030)
11. May live location sharing be switched on for groups that may include minors? What safeguards (adult owner, no tracking of minors, default off, parental consent) are required? (OQ-035, ADR 0006)
12. Does the "tracking or behavioural monitoring of children" restriction apply to a family group sharing positions with each other?
13. Is it acceptable that location is held in server memory only, and shared among group members, with a one-time consent plus the browser prompt?
14. If SOS dispatch, photos or missing-person listings are ever added, what is required first? (Currently out of scope and off.)
15. Partners must be 18 or older, self-declared by a tick: is that enough?

### Gate 3: donations and money

16. Confirm that no donation or payment feature is offered and none is needed for v1.
17. Advertise: rates are not published; the app shows "Sponsored" labelled strips later. Any advertising rules, disclosure or approval duties? Is it right to receive money by direct arrangement with advertisers? Tax or registration needed for an individual earning advertising income (counsel or accountant)? (OQ-050)

### Gate 4: trademark, assets and disclaimers

18. Can the name "Pushkara Mitra" and the event name be used without clearance? Any search or filing advice?
19. Is the independent-app disclaimer (te, en, hi) adequate, and is contacting the official organisers (OQ-018) advisable or required?
20. Liability for wrong information (dates, helplines, ghat details, crowd levels, volunteer river-level reports): what wording limits liability, and is "From a volunteer, not an official figure" sufficient (OQ-045)?
21. Map data, fonts, icons, MET Norway CC BY 4.0 credit: are the attributions in `docs/legal/third-party-attributions.md` and `asset-permissions.md` enough? (OQ-043)
22. Which licence for the public repository (currently "all rights reserved") (OQ-008)?
23. Terms of use for the app: needed? Who drafts? Governing law and jurisdiction.

### Gate 5: CERT-In and security

24. Do the CERT-In directions (incident reporting, log retention, time sync) apply to an individual operating this service? If yes, what must be kept and for how long, given the app keeps no request logs of its own (OQ-007, OQ-017)?
25. Is the security contact arrangement acceptable (SECURITY.md, `docs/operations/breach-response.md`)?
26. Is the self-test plus a later independent test enough evidence of "reasonable security safeguards"?

## Part C: what to bring back, and how I use it

Bring for each numbered question: the answer (yes, no or conditions), any wording the lawyer wants changed, the lawyer's name and the date. Send them to me as text or a document, one section per gate.

| You give me                                           | I do                                                                                                               |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Answers and wording                                   | Update the notice, consent text, disclaimer and app strings; ask you to review te/hi; add tests; list every change |
| Name and date of the session                          | Record in OQ-024 and each linked OQ                                                                                |
| Decisions to wait or skip a gate                      | Record "owner decision, no counsel review"; never "approved"                                                       |
| "Gate N is signed off by X on date" with the document | Set the gate's status in release-readiness with the evidence reference                                             |

If the owner launches without counsel, the five gates stay NOT STARTED or NEEDS REVIEW in the repository, the owner's decision is recorded, and the notice and disclaimers must still state only what is true.
