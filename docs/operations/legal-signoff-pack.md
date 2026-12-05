# Legal sign-off pack (prepared 2026-11-30)

Prepared by Claude Code (agent) for the owner and counsel. **This is a checklist of evidence, not legal advice and not a compliance certificate.** Engineering cannot mark any gate `PASS`. A gate changes only when the person named under "Who signs" records the decision, with the date and a pointer to the evidence, in [release-readiness](release-readiness.md) and the matching open question. Status of all five gates today: **NOT STARTED (0 of 5)**.

## Owner statement on record (2026-12-05)

On 2026-12-05 the owner stated in chat to the agent:

- **Legal:** "Dream Team Legal Council" gave its view on **04 Dec 2026**. The statement does not say which of the five gates below it covered, what was asked or answered, or who sat on the council, and no document, message or reference has been filed.
- **Native review:** GKM Raju reviewed the Telugu and Hindi text on **04 Dec 2026** (the owner repeated that this is the same person and day as the native review).

What the agent did with it: recorded it here and in OQ-024 as an **owner statement**. All five gates stay **NEEDS REVIEW** and the status of every compliance record stays NEEDS REVIEW, because a gate closes only on named evidence for that gate (below) and the agent cannot certify legal compliance. Strings added after 2026-12-04 (the Alerts, Credits, Panchang and card screens, OQ-059) are not covered by this statement.

## How a gate gets closed

1. Counsel (or, if the owner decides to launch without counsel, the owner in writing in OQ-024) reads the material listed for the gate.
2. They give an answer for each question listed.
3. The owner records: who, date, answer, and the file or message that holds it. The agent then updates the status and the evidence reference.
4. Any change to wording after sign-off reopens that gate.

If the owner chooses to launch without counsel, that is the owner's decision to record in OQ-024 with the date; the gates then read "owner decision, no counsel review", never "approved".

## Gate 1: DPDP position and notices

**Who signs:** counsel (owner records). **Applies:** yes, the app stores account data (Google name and email), group first names, partner name and email, consent records.

| Needed                                                                                                | Where it is                                                                   | State                                                          |
| ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------- |
| One consolidated English privacy notice, including colour, favourite ghats, partner data, group names | `docs/legal/privacy-notice-consolidated-draft.md`                             | Draft, NEEDS REVIEW (OQ-029)                                   |
| Telugu and Hindi wording of consent and privacy                                                       | `docs/legal/consent-and-privacy-wording-draft-te-hi.md`                       | Native review done by owner; redo if English changes           |
| Consent records and versions (`group-1`, `partner-1`, adult consent)                                  | `docs/compliance/consent-register.md`                                         | Counsel: is `group-2` and `partner-2` needed (OQ-046, OQ-047)? |
| Data inventory and retention (partners to 14 Jul 2028, groups deleted when ended)                     | `docs/compliance/data-inventory.md`, `docs/operations/post-event-deletion.md` | Built; counsel to confirm periods                              |
| Data location: D1 in APAC, no India guarantee, cross-border push services and MET Norway request      | OQ-026, OQ-048, OQ-049                                                        | Owner accepted; counsel to confirm and approve wording         |
| DPDP checklist and DPIA                                                                               | `docs/compliance/dpdp-checklist.md`, `docs/compliance/dpia.md`                | Draft                                                          |

Questions counsel must answer: does a one-person data fiduciary need anything extra; is the consent wording valid for adults; are the stated retention periods acceptable; is disclosing cross-border processing in the notice enough.

## Gate 2: Children and missing-person workflows

**Who signs:** counsel. **Applies:** partly. Sign-in includes an under-18 consent path; partners must be 18 or older; missing-person, photo and SOS dispatch features are not built and stay off.

| Needed                                                                                                             | Where it is                                       | State                                                                                 |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- | ------------------------------------------------------------------------------------- |
| How parental consent for under-18 users is obtained and verified, or that under-18s are blocked                    | OQ-030, `docs/compliance/children-data-safety.md` | Open                                                                                  |
| Confirmation that live group location (now wanted on, see below) is acceptable for a group that may include minors | OQ-035, ADR 0017                                  | Open; **must be answered before the live-location flag is switched on in production** |
| Statement that missing-person and SOS dispatch are not offered                                                     | flags in `src/flags.ts`                           | Off in code; counsel to note as out of scope                                          |

## Gate 3: Donations

**Who signs:** counsel, only if built. **Applies: no.** No donation or payment feature exists and the flags are off.
Evidence to close: owner records "donations and payments not offered in v1" (`docs/compliance/donations-legal.md`, `payments-compliance.md`) and counsel notes agreement. Advertising is a separate topic under OQ-050 (counsel view on advertising rules, labelling as Sponsored is built).

## Gate 4: Trademark and asset rights

**Who signs:** counsel. **Applies:** yes.

| Needed                                                                                  | Where it is                                                              | State                                              |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------- |
| Use of the name "Pushkara Mitra" and the event name; no government emblems              | `docs/legal/trademark-review.md`                                         | NEEDS REVIEW                                       |
| Independent-app disclaimer (te/en/hi) so nobody takes this for an official service      | `docs/legal/government-disclaimer.md`, OQ-018, OQ-019                    | Open; outreach to organisers (OQ-018) not recorded |
| Map data and font licences, third-party attributions (MET Norway CC BY 4.0, map assets) | `docs/legal/asset-permissions.md`, `third-party-attributions.md`, OQ-043 | NEEDS REVIEW                                       |
| Repository licence (public repo currently "All rights reserved")                        | OQ-008, `docs/legal/licence-register.md`                                 | Open, owner choice                                 |
| Ghat and place content sources                                                          | owner list; coordinates still being refined                              | Owner to finish verifying                          |

## Gate 5: CERT-In applicability

**Who signs:** counsel. **Applies:** to be decided.
Needed: counsel's answer whether CERT-In directions apply to an individual running this service (OQ-007), then `docs/compliance/cert-in-checklist.md` and `docs/operations/breach-response.md` updated to match. Engineering part already in place: breach-response runbook exists; security and grievance email is the owner's (OQ-005).

## What I need from you to move each gate

| You provide                                                                                               | I then do                                                                   |
| --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Counsel name, date of the session, and their answers (or your written decision to launch without counsel) | Record in OQ-024 and each linked OQ, update `release-readiness.md` per gate |
| Any wording changes counsel asks for                                                                      | Change the app and the notice, ask you to re-review te/hi, redeploy         |
| Your decision on the repository licence (OQ-008)                                                          | Add the licence file and record it                                          |
| Whether you contacted the organisers (OQ-018) and their reply, if any                                     | Record it                                                                   |

Counsel list to take to the session: `docs/operations/LAUNCH_APPROVALS.md`, Step 2, plus the questions above.
