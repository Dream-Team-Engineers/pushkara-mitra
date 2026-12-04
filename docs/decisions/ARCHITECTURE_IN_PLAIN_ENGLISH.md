# Pushkara Mitra: the architecture in plain English

> **Out of date (noted 2026-12-03).** This is a snapshot of 2026-11-18. The database, maps, staff console, groups and partners described here as planned or absent now exist. See PROJECT_STATUS.md for the current state.

A short guide to every decision we have recorded (ADRs 0001 to 0016, 0021 and 0022), written for people who do not write code. Prepared 2026-11-18. This is a summary, not legal advice, and it does not say the app is legally compliant. Where a decision is only proposed, it says so.

## The big picture

```mermaid
flowchart TD
  P["Pilgrim's phone<br/>The app works even with no internet.<br/>Notes and saved ghats stay on the phone."]
  S["Our service on Cloudflare<br/>The single place the app talks to"]
  I["Public information<br/>Ghats, timings, maps, emergency numbers<br/>(no sign-in needed)"]
  G["Group location<br/>Shared live, never saved.<br/>It vanishes when the group closes."]
  R["A few small records<br/>Consent, deletion requests, reports"]
  L["Google sign-in<br/>Only for people who add reports"]
  F["Staff console<br/>Staff sign in with extra security"]
  E["SOS help request<br/>Sent in several ways,<br/>even on a weak network"]

  P -->|everyone| S
  P -.->|only to contribute| L
  L --> S
  S --> I
  S --> G
  S --> R
  F --> S
  P --> E
  E --> S
  E -.->|text message and a staff phone call| F
```

**How to read it:** the pilgrim's phone does most of the work and holds most of the personal information. Our service in the middle shows public information, passes live group location along without saving it, and keeps only a few small records. Sign-in is needed only to add reports, and staff have their own, stronger sign-in.

## The decisions, in order

| #    | Decision                       | What it means in plain words                                                                                                                                               | Status                                              |
| ---- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| 0001 | Write decisions down           | Every important choice is recorded so we can explain it months later to lawyers or auditors.                                                                               | Accepted                                            |
| 0002 | Simple, safe releases          | Small changes, automatic safety checks, every change goes to a test site first. Since 14 Nov the owner works directly on the main branch with no pull requests.            | Accepted, then changed by the owner                 |
| 0003 | Works offline                  | Crowds can overload phone networks, so core information must work without internet. The app never stores personal data in its offline copy.                                | Accepted                                            |
| 0004 | Live location is never saved   | Group location lives only in short-term memory and disappears. Nobody, including us, can look it up later. A test blocks any code that tries to save it.                   | Proposed (test-site exception approved)             |
| 0005 | Keep logs small and safe       | Our system logs record only that something happened, never location, messages or payments. Whether logs must be kept in India for 180 days still has to be checked.        | Proposed                                            |
| 0006 | Children and dependents        | Adults register only themselves. Nothing about children is built until a lawyer approves it.                                                                               | Proposed, blocked until lawyer review               |
| 0007 | Code is public, one maintainer | The code is public for now and one person maintains it. Automatic checks are the safety net, and we never claim an outside review happened when it did not.                | Owner chose; set-up checks pending                  |
| 0008 | Who can sign in                | Everyone can browse without an account. Pilgrims sign in with Google only for certain actions. Staff use a separate, stronger login. Google sign-in now exists in the app. | Proposed                                            |
| 0009 | (no document)                  | The number 0009 was never used in the repository.                                                                                                                          | None                                                |
| 0010 | Error tracking                 | If something breaks, we record a safe, minimal message with no passwords, location or personal details. No outside tracking service is switched on.                        | Proposed                                            |
| 0011 | How the app is built           | A small, fast app that works well on low-cost Android phones, in Telugu first, hosted on Cloudflare. It is built with Preact, TypeScript and Vite.                         | Accepted by the owner                               |
| 0012 | Where the service runs         | One service on Cloudflare, with a small database for non-location records. The free plan is for testing only. A paid plan is needed before festival crowds.                | Proposed                                            |
| 0013 | Supabase database              | An earlier idea to use Supabase for the database.                                                                                                                          | Replaced by 0018                                    |
| 0014 | Clerk for login                | An earlier idea to use Clerk, with phone and WhatsApp codes.                                                                                                               | Replaced by 0018                                    |
| 0015 | SOS in several ways            | An SOS goes out by live connection, a backup web request, a saved-offline queue, a text message, and a staff phone call. Still to decide: how to handle location safely.   | Proposed                                            |
| 0016 | App connection and maps        | A simple typed link between app and service, and maps built from free OpenStreetMap data stored on Cloudflare so they work offline. Map credit text is required.           | Proposed                                            |
| 0017 | Collect as little as possible  | Most things need no sign-in, personal notes stay on the phone, there is a clear consent notice, and accounts are deleted after the festival.                               | Proposed                                            |
| 0018 | Database and login direction   | Use Cloudflare's own small database and Google sign-in. No Supabase or Clerk for now. Fewer companies hold data and there are no per-user fees in crowds.                  | Owner chose this on 18 Nov; formal approval pending |

## What is still open

- **A lawyer has not been engaged.** Open items: how long records must be kept, whether an "I am 18 or older" tick box is enough, whether data may sit outside India, and the rules for children.
- **Pilgrim Pass and My Group:** do they work with no account, or need Google sign-in?
- **SOS and location:** an SOS is most useful with a location, but our rule says location is never saved. We must decide how to reconcile these.
- **Festival crowd size:** we have no official forecast, so we have not tested capacity and make no claim about it.
- **Production release:** needs the owner's explicit approval and the legal and security reviews first.

Full details, sources and open questions: the individual ADR files in this folder and [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md).
