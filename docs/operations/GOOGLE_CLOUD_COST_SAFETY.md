# Google Cloud Cost-Safety & Terms Verification Checklist

All Google API calls in Pushkara Mitra run **only inside the Cloudflare Worker** (never in the browser, except the browser's unavoidable Web Push service endpoint and user-tapped `youtube-nocookie.com` embeds when `FLAG_YOUTUBE` is enabled).

## 1. Project & Key Isolation (Before Enabling Any Key)

- [ ] Create a dedicated Google Cloud project for Pushkara Mitra (`pushkara-mitra-prod`).
- [ ] Enable **ONLY** the APIs actually used:
  - Google Sheets API (`sheets.googleapis.com`) — always needed for CMS pull
  - Cloud Translation API (`translate.googleapis.com`) — for build-time / admin translation
  - YouTube Data API v3 (`youtube.googleapis.com`) — optional (`FLAG_YOUTUBE` default OFF)
  - Gemini API (`generativelanguage.googleapis.com`) — optional (`FLAG_GEMINI_SUMMARIES` default OFF)
- [ ] Service Account (`GOOGLE_SA_JSON`):
  - Grant **no** IAM project-level roles (no Editor, no Viewer).
  - Share the single Admin CMS Google Sheet **Viewer (read-only)** with the service account email.
  - Store the JSON key only via `npx wrangler secret put GOOGLE_SA_JSON` and the Sheet ID via `npx wrangler secret put GOOGLE_SHEET_ID`.
- [ ] API Keys:
  - Create a separate API key for Cloud Translation (`GOOGLE_TRANSLATE_API_KEY`) restricted solely to **Cloud Translation API** (no unrestricted keys).
  - If enabling YouTube (`FLAG_YOUTUBE=enabled`), create a separate API key (`YOUTUBE_API_KEY`) restricted solely to **YouTube Data API v3**.
  - Store all keys only via `wrangler secret put`. Never commit keys or `.dev.vars` to git.
- [ ] VAPID Keys (`VAPID_PUBLIC`, `VAPID_PRIVATE`, `VAPID_SUBJECT`):
  - Generate with `node scripts/generate-vapid.mjs` (or ECDSA P-256 JWK).
  - Store `VAPID_PRIVATE` only via `npx wrangler secret put VAPID_PRIVATE`. Never put `VAPID_PRIVATE` in `wrangler.toml`.

## 2. Hard Quota Caps & Billing Verification (Verified 2026-12-04)

| API                                       | Free Quota / Allowance                                                                                              | Billing Required?                                                | Behavior at Quota Cap                                                                       | Hard Cap / Guard Configured                                                                                                                                     |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Google Sheets API v4**                  | 300 read requests/min per project, 60/min per user; no per-call charge                                              | No (within free quota)                                           | Returns `429 RESOURCE_EXHAUSTED`                                                            | Cron runs every 15 min (notices) + hourly (timetables) with SHA-256 ETag skip                                                                                   |
| **Cloud Translation Basic (v2)**          | **500,000 characters/month** free ($10 monthly credit; unused credit does not roll over); $20 / 1M chars thereafter | **Yes** — Cloud Billing account required to call Translation API | With billing enabled, usage past 500k chars **bills automatically** unless capped in Quotas | Worker D1 counter (`translation_quota`) enforces hard stop at **400,000 chars/month**; also set manual daily/minute char quota in Google Cloud Console > Quotas |
| **Gemini API (default OFF)**              | Unpaid free tier vs Paid tier (billing linked)                                                                      | Optional (Free tier available)                                   | Returns `429` at RPM/TPM/RPD limit                                                          | **Default OFF** (`FLAG_GEMINI_SUMMARIES` unset). Never send user input                                                                                          |
| **YouTube Data API v3 (default OFF)**     | **10,000 units/day** free; `playlistItems.list` = **1 unit/call** (`search` = 100 units)                            | No (within 10,000 units/day)                                     | Returns `403 quotaExceeded`                                                                 | **Default OFF** (`FLAG_YOUTUBE` unset). 6-hour cron = 4 units/day                                                                                               |
| **FCM HTTP v1 (alternative to Web Push)** | Free, unlimited monthly volume; default rate **600,000 messages/min**                                               | No                                                               | Returns `429 RESOURCE_EXHAUSTED`                                                            | Standard Web Push with VAPID is used instead (no Firebase client SDK)                                                                                           |

> [!WARNING]
> **Free tier allowances are NOT automatic spend cutoffs when billing is enabled.** Once a Cloud Billing account is attached (required for Cloud Translation API), traffic above 500,000 chars/month is billed unless stopped by application guards and Google Cloud Console quota caps. Always:
>
> 1. Lower the Cloud Translation API daily/per-100s character quota in **APIs & Services > Quotas** to match your safe cap.
> 2. Configure a Google Cloud Billing **Budget Alert** at a low threshold (e.g., \$1 / \$5) — noting that budget alerts alone are notifications, not automatic shutoffs.
> 3. Keep Pushkara Mitra's D1 `translation_quota` hard stop at **400,000 chars/month** (`MONTHLY_CHAR_LIMIT = 400_000`) and trigger `/admin/translate` only manually/at build time.

## 3. Verified Terms & Data-Handling Notes (Checked 2026-12-04)

- **Cloud Translation Basic (v2):**
  - Storing translated strings in D1 (`i18n_translation`) for application localization is permitted; do not use outputs to train or build a competing standalone translation service.
  - Cloud Translation v2 does not use customer API inputs to train Google's base models.
  - All machine translations stay marked `is_machine = 1`, `review_status = 'pending'` until approved by a native Telugu/Hindi speaker in the Sheet (`translations_override` tab wins over machine output).
- **Gemini API (`FLAG_GEMINI_SUMMARIES`, default OFF):**
  - **Free Tier (no billing linked):** Google may collect prompts/responses and allow human reviewers to read/annotate them to train and improve Google products (except EEA/UK/CH). **Never send user input, PII, or private content.**
  - **Paid Tier (billing linked):** Prompts/responses are not used to train Google models (transiently checked for abuse/safety).
  - Keep **OFF** unless explicitly enabled for public English summaries only.
- **YouTube API Services (`FLAG_YOUTUBE`, default OFF):**
  - **30-Day Caching Rule:** General / non-authorized metadata (`title`, `published_at`, `channel_title`) may be cached for at most **30 calendar days**, after which it must be refreshed or deleted.
  - `src/google/youtube.ts` stores only `id`, `title`, `published_at`, `channel_title`, `fetched_at` (never mirrors thumbnails or video files) and runs `purgeExpiredYouTubeVideos()` on cron + queries filter `fetched_at >= now - 30 days`.
  - Frontend uses a click-to-load placeholder (`YouTubeEmbed.tsx`) with a pre-load privacy notice; no request goes to `youtube-nocookie.com` until the user taps.

## 4. Operational Health Monitoring

- Every Google API call logs to D1 `fetch_log` (`source`, `status`, `rows_ok`, `rows_skipped`, `detail`, `created_at`).
- Check `GET /api/health` with `Authorization: Bearer <ADMIN_TOKEN>` to view:
  - `lastSuccessBySource`
  - `syncState` (`cms_sync_state` hashes and timestamps)
  - `translationQuota` (`charsUsed`, `limit: 400000`, `remaining`)
  - `recentFetchLog`
  - `pushSubscriptions` count
  - `flags` status
