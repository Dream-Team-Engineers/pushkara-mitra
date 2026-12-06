# 0021. Data minimisation and DPDP posture ("near-zero database") — proposal from two engineering briefs

Status: **PROPOSED — not accepted. No approval is recorded.** Prepared 2026-11-18 (IST) from two internal briefs: _Pushkara Mitra DPDP Compliance & Data Minimization Brief (v2)_ and _Pushkara Mitra Database & Auth Architecture Brief_ (both November 2026, prepared for Dream Team Engineers). Engineering analysis only. Legal conclusions stay with counsel (none engaged, OQ-024). Nothing here certifies compliance (CLAUDE.md rule 8).

Related: [ADR 0004](0004-ephemeral-location.md), [0005](0005-log-residency-and-minimisation.md), [0006](0006-children-and-dependents.md), [0008](0008-user-authentication.md), [0012](0012-backend-architecture-and-d1.md), [0013](0013-database-supabase-postgres-drizzle.md), [0014](0014-auth-clerk-anonymous-first.md), [0022](0022-database-and-auth-direction-reconciliation.md).

## 1. Principle

Collect and store as little personal data as the product needs. Data that never reaches a server cannot be breached, retained too long or produced on demand. The briefs' core idea, which this ADR adopts as a design goal: **anonymous by default, login only for contributors, local-first storage on the device, location in Durable Object memory only.**

The briefs add that DPDP obligations "only attach to personal data collected or stored on servers". That sentence is **not adopted**: it is a legal claim nobody has verified, and the Act is written around processing of digital personal data, not around where it sits (OQ-062). The design goal stands without it, because less server-side data is better regardless.

## 2. What the proposal adopts (engineering decisions, pending approval)

| #   | Decision                                                                                                                                                                                                                                                                                                 | Consistent with               |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| D1  | **Anonymous default.** Ghats, timings, offline maps, emergency numbers and ephemeral group codes need no account.                                                                                                                                                                                        | ADR 0004, 0008, 0014          |
| D2  | **Contributor-only login.** Sign-in is triggered only for ghat updates, crowd reports, lost-and-found entries and moderation.                                                                                                                                                                            | ADR 0008 candidate            |
| D3  | **Local-first personal data.** Itineraries, notes and saved ghats live in the pilgrim's IndexedDB, not on a server. Server sync only if a later ADR approves it.                                                                                                                                         | ADR 0003                      |
| D4  | **Location is memory-only.** `GroupLocation` Durable Object memory, zero disk writes. Unchanged.                                                                                                                                                                                                         | ADR 0004, CLAUDE.md rule 1    |
| D5  | **Standalone bilingual consent card** (English and Telugu) before sign-in, never bundled. It states: data collected, purpose, a one-tap "Delete my account and data", and the grievance contact.                                                                                                         | Existing privacy notice draft |
| D6  | **Contributor warning** on public report forms: do not post phone numbers, ID numbers or private names. This reduces risk; it is **not** a legal exemption (see section 4).                                                                                                                              | -                             |
| D7  | **Pseudonymised subject reference.** Store a salted hash (or the provider's opaque subject ID) instead of the email wherever no outbound email is needed.                                                                                                                                                | ADR 0012 section 5            |
| D8  | **Compact server records only:** consent and withdrawal rows (subject reference, policy version, timestamp, status), a small erasure/correction ticket table, and moderation records. No bulk logs in the database; operational logs go to a separate log sink with a lifecycle rule (ADR 0005, OQ-017). | ADR 0005                      |
| D9  | **Post-event deletion.** Account records are erased after the event on a published schedule, with advance notice to the user. The brief proposes 30 days after the event ends and a 48-hour reminder; both are proposals, and the reminder needs an email address (see OQ-042).                          | BF-08                         |

## 3. Retention matrix: what the brief says and what is verified

The brief's table lists statutory retention periods (one year for consent, access and grievance records; 180 days for CERT-In logs). **None of those periods or the rule numbers it cites has been checked against the Gazette text, so they are NOT relied on here (OQ-060).** The table below states only the design intent.

| Data                               | Server?                  | Design intent                                           | Retention period                        |
| ---------------------------------- | ------------------------ | ------------------------------------------------------- | --------------------------------------- |
| Consent and withdrawal records     | Yes, compact             | D8                                                      | NEEDS REVIEW (OQ-060)                   |
| Access and security logs           | Yes, in a log sink       | ADR 0005; no coordinates, bodies or tokens              | NEEDS REVIEW (OQ-060, OQ-007)           |
| Grievance and deletion tickets     | Yes, active tickets only | Small ticket table                                      | NEEDS REVIEW; brief proposes 90-day SLA |
| Contributor reports and moderation | Yes                      | Needs a retention rule and a deletion path that fits D9 | NEEDS REVIEW                            |
| Group and GPS location             | **No**                   | D4                                                      | None (memory only)                      |
| Itineraries, notes, saved ghats    | **No**                   | D3                                                      | On device only                          |

## 4. Claims in the briefs that this ADR does not accept as written

| Brief statement                                                                                       | Finding                                                                                                                                                                                                                                                                                                                   |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Section 3 of the DPDP Act exempts publicly available data", so contributor posts need only a warning | Section 3(c)(ii) excludes personal data that the **data principal** made public, or that someone made public under a legal obligation. A contributor posting **another person's** details is not covered. The warning (D6) is good practice, but moderation and removal handling are still needed. Source: see section 7. |
| Salted hash of the Google subject ID makes the database "near zero"                                   | A hash of a stable identifier is still a persistent identifier. Treat it as personal data (pseudonymous), not anonymous.                                                                                                                                                                                                  |
| 18+ self-declaration "avoids" verifiable parental consent                                             | Not established. Whether a checkbox is enough, and how this fits ADR 0006, needs counsel (OQ-061). The age gate may still be a sensible first control.                                                                                                                                                                    |
| 30-day post-event wipe "retaining only anonymised 1-year statutory logs"                              | Mixes two things: a deletion schedule (ours) and statutory retention (unverified). Statutory logs may not be anonymous. Counsel to decide (OQ-060, OQ-042).                                                                                                                                                               |
| The GPS / Group Location row shows retention rules "Yes (Rule 6 & 8)" beside a "No (ADR 0004)" cell   | The matrix is garbled in the PDF: rows and columns are misaligned. Do not infer a retention rule for location. The ADR 0004 position (no storage) stands.                                                                                                                                                                 |

## 5. Dates (from secondary sources, retrieved 2026-11-18; confirm in the Gazette)

Secondary sources report that the DPDP Rules were notified on 13 November 2025, with most obligations commencing 18 months later, on **13 May 2027** (one source says 14 May). The 2027 festival (provisionally 26 June to 7 July, OQ-004) therefore falls **after** the main obligations start. Plan for the Rules to apply at event time. Do not state any effective date in user-facing text until counsel confirms it.

## 6. Consequences

- Smaller breach and retention surface, and a smaller database, if D1-D3 hold.
- Contributor features need identity, so the anonymous/contributor split must be designed so the offline shell never depends on sign-in.
- Features that looked like they needed accounts (Pilgrim Pass, My Group) must be redesigned around device-local state or ephemeral codes, or be explicitly kept behind login (OQ-064).
- Does not remove the need for a privacy notice, a grievance process, deletion handling or counsel review.

## 7. Sources used for the verified facts above (retrieved 2026-11-18)

- DPDP Rules 2025 notification and staggered commencement: Bar and Bench, "MeitY notifies final Digital Personal Data Protection Rules 2025"; SCC Online, "Digital Personal Data Protection Rules 2025: key highlights" (2025-12-26). Secondary sources; Gazette text not read.
- Section 3(c)(ii): dpdpa.com section 3 page; India Briefing, "India DPDP Act publicly available personal data". Secondary sources; official Act text not read in this session.
