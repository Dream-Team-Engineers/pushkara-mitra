import { z } from 'zod';
import { envFlags } from '../flags';

/**
 * Build-time / admin-triggered Cloud Translation Basic (v2) service.
 * NEVER called per user request.
 * - Batches up to 100 strings per API request.
 * - Enforces a monthly 400,000-character budget guard in D1 (`translation_quota`).
 * - Stores machine results with `is_machine = 1` and `review_status = 'pending'`.
 * - `translations_override` (from Google Sheet) always wins over machine output.
 * - Optional Gemini API summary drafting is strictly OFF by default (`FLAG_GEMINI_SUMMARIES`)
 *   and accepts public English text only (never user input).
 */
const TRANSLATE_URL = 'https://translation.googleapis.com/language/translate/v2';
const GEMINI_URL =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
const FETCH_TIMEOUT_MS = 10_000;
export const TRANSLATE_BATCH_LIMIT = 100;
export const MONTHLY_CHAR_LIMIT = 400_000;

export type TargetLang = 'te' | 'hi';

export interface TranslateEnv {
  readonly DB?: D1Database | undefined;
  readonly GOOGLE_TRANSLATE_API_KEY?: string | undefined;
  readonly GEMINI_API_KEY?: string | undefined;
  readonly FLAG_GEMINI_SUMMARIES?: string | undefined;
}

export interface TranslationCandidate {
  readonly key: string;
  readonly sourceEn: string;
  readonly targetLang: TargetLang;
}

export interface TranslateBatchResult {
  readonly status: 'ok' | 'noop' | 'quota_blocked' | 'error';
  readonly translatedCount: number;
  readonly charsRequested: number;
  readonly charsUsedMonth: number;
  readonly monthlyLimit: number;
  readonly detail?: string;
}

const translateApiSchema = z.object({
  data: z.object({
    translations: z.array(
      z.object({
        translatedText: z.string(),
      }),
    ),
  }),
});

export function currentMonthKey(nowMs: number = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 7);
}

export async function getMonthlyCharsUsed(
  db: D1Database,
  month: string = currentMonthKey(),
): Promise<number> {
  const row = await db
    .prepare('SELECT chars_used FROM translation_quota WHERE month = ?')
    .bind(month)
    .first<{ chars_used: number }>();
  return row?.chars_used ?? 0;
}

/**
 * Finds English strings from `cms_notice`, `cms_timetable`, `cms_darshan_timing`, or supplied
 * curated UI strings that are missing `te` or `hi` values in D1 (and have no override).
 */
export async function findMissingTranslations(
  db: D1Database,
  curatedStrings: readonly { readonly key: string; readonly en: string }[] = [],
): Promise<TranslationCandidate[]> {
  const [{ results: overrides }, { results: existing }, { results: notices }] = await Promise.all([
    db
      .prepare('SELECT key, lang FROM translations_override')
      .all<{ key: string; lang: TargetLang }>(),
    db.prepare('SELECT key, lang FROM i18n_translation').all<{ key: string; lang: TargetLang }>(),
    db
      .prepare('SELECT id, title_en, title_te, title_hi, body_en, body_te, body_hi FROM cms_notice')
      .all<{
        id: string;
        title_en: string;
        title_te: string | null;
        title_hi: string | null;
        body_en: string;
        body_te: string | null;
        body_hi: string | null;
      }>(),
  ]);

  const hasSet = new Set<string>();
  for (const r of overrides) hasSet.add(`${r.key}|${r.lang}`);
  for (const r of existing) hasSet.add(`${r.key}|${r.lang}`);

  const candidates: TranslationCandidate[] = [];
  for (const item of curatedStrings) {
    if (item.en.trim() === '') continue;
    for (const lang of ['te', 'hi'] as const) {
      if (!hasSet.has(`${item.key}|${lang}`)) {
        candidates.push({ key: item.key, sourceEn: item.en, targetLang: lang });
      }
    }
  }

  for (const n of notices) {
    if ((n.title_te === null || n.title_te === '') && !hasSet.has(`notice.${n.id}.title|te`)) {
      candidates.push({ key: `notice.${n.id}.title`, sourceEn: n.title_en, targetLang: 'te' });
    }
    if ((n.title_hi === null || n.title_hi === '') && !hasSet.has(`notice.${n.id}.title|hi`)) {
      candidates.push({ key: `notice.${n.id}.title`, sourceEn: n.title_en, targetLang: 'hi' });
    }
    if ((n.body_te === null || n.body_te === '') && !hasSet.has(`notice.${n.id}.body|te`)) {
      candidates.push({ key: `notice.${n.id}.body`, sourceEn: n.body_en, targetLang: 'te' });
    }
    if ((n.body_hi === null || n.body_hi === '') && !hasSet.has(`notice.${n.id}.body|hi`)) {
      candidates.push({ key: `notice.${n.id}.body`, sourceEn: n.body_en, targetLang: 'hi' });
    }
  }
  return candidates;
}

/**
 * Translates missing strings in batches of <= 100 via Cloud Translation Basic v2.
 * Refuses to call the API once monthly character count would exceed 400,000.
 */
export async function translateMissingStrings(
  env: TranslateEnv,
  candidates: readonly TranslationCandidate[],
  fetcher: typeof fetch = fetch,
  nowMs: number = Date.now(),
): Promise<TranslateBatchResult> {
  const db = env.DB;
  if (db === undefined) {
    return {
      status: 'error',
      translatedCount: 0,
      charsRequested: 0,
      charsUsedMonth: 0,
      monthlyLimit: MONTHLY_CHAR_LIMIT,
      detail: 'DB not configured',
    };
  }
  const month = currentMonthKey(nowMs);
  const nowIso = new Date(nowMs).toISOString();
  let used = await getMonthlyCharsUsed(db, month);

  if (candidates.length === 0) {
    return {
      status: 'noop',
      translatedCount: 0,
      charsRequested: 0,
      charsUsedMonth: used,
      monthlyLimit: MONTHLY_CHAR_LIMIT,
    };
  }

  const totalChars = candidates.reduce((sum, c) => sum + c.sourceEn.length, 0);
  if (used >= MONTHLY_CHAR_LIMIT || used + totalChars > MONTHLY_CHAR_LIMIT) {
    await db
      .prepare(
        'INSERT INTO fetch_log (source, status, rows_ok, rows_skipped, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .bind(
        'translate:v2',
        'quota_blocked',
        0,
        candidates.length,
        `Monthly char limit reached (${String(used)} + ${String(totalChars)} > ${String(MONTHLY_CHAR_LIMIT)})`,
        nowIso,
      )
      .run();
    return {
      status: 'quota_blocked',
      translatedCount: 0,
      charsRequested: totalChars,
      charsUsedMonth: used,
      monthlyLimit: MONTHLY_CHAR_LIMIT,
      detail: 'Monthly 400,000 character guard triggered',
    };
  }

  const apiKey = env.GOOGLE_TRANSLATE_API_KEY?.trim();
  if (apiKey === undefined || apiKey === '') {
    await db
      .prepare(
        'INSERT INTO fetch_log (source, status, rows_ok, rows_skipped, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .bind(
        'translate:v2',
        'error',
        0,
        candidates.length,
        'GOOGLE_TRANSLATE_API_KEY not configured',
        nowIso,
      )
      .run();
    return {
      status: 'error',
      translatedCount: 0,
      charsRequested: totalChars,
      charsUsedMonth: used,
      monthlyLimit: MONTHLY_CHAR_LIMIT,
      detail: 'GOOGLE_TRANSLATE_API_KEY not configured',
    };
  }

  let translatedCount = 0;

  for (const targetLang of ['te', 'hi'] as const) {
    const forLang = candidates.filter((c) => c.targetLang === targetLang);
    for (let i = 0; i < forLang.length; i += TRANSLATE_BATCH_LIMIT) {
      const batch = forLang.slice(i, i + TRANSLATE_BATCH_LIMIT);
      const batchChars = batch.reduce((sum, c) => sum + c.sourceEn.length, 0);

      if (used + batchChars > MONTHLY_CHAR_LIMIT) {
        await db
          .prepare(
            'INSERT INTO fetch_log (source, status, rows_ok, rows_skipped, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)',
          )
          .bind(
            'translate:v2',
            'quota_blocked',
            translatedCount,
            candidates.length - translatedCount,
            'Stopped mid-run at 400,000 char guard',
            nowIso,
          )
          .run();
        return {
          status: 'quota_blocked',
          translatedCount,
          charsRequested: totalChars,
          charsUsedMonth: used,
          monthlyLimit: MONTHLY_CHAR_LIMIT,
          detail: 'Stopped mid-run at 400,000 char guard',
        };
      }

      const response = await fetcher(`${TRANSLATE_URL}?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          q: batch.map((b) => b.sourceEn),
          source: 'en',
          target: targetLang,
          format: 'text',
        }),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });

      if (!response.ok) {
        const msg = `Cloud Translation v2 failed (${String(response.status)})`;
        await db
          .prepare(
            'INSERT INTO fetch_log (source, status, rows_ok, rows_skipped, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)',
          )
          .bind(
            'translate:v2',
            'error',
            translatedCount,
            candidates.length - translatedCount,
            msg,
            nowIso,
          )
          .run();
        return {
          status: 'error',
          translatedCount,
          charsRequested: totalChars,
          charsUsedMonth: used,
          monthlyLimit: MONTHLY_CHAR_LIMIT,
          detail: msg,
        };
      }

      const parsed = translateApiSchema.safeParse(await response.json());
      if (!parsed.success || parsed.data.data.translations.length !== batch.length) {
        const msg = 'Cloud Translation v2 response malformed';
        await db
          .prepare(
            'INSERT INTO fetch_log (source, status, rows_ok, rows_skipped, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)',
          )
          .bind(
            'translate:v2',
            'error',
            translatedCount,
            candidates.length - translatedCount,
            msg,
            nowIso,
          )
          .run();
        return {
          status: 'error',
          translatedCount,
          charsRequested: totalChars,
          charsUsedMonth: used,
          monthlyLimit: MONTHLY_CHAR_LIMIT,
          detail: msg,
        };
      }

      const statements: D1PreparedStatement[] = [];
      for (let j = 0; j < batch.length; j++) {
        const item = batch[j];
        const tr = parsed.data.data.translations[j];
        if (item === undefined || tr === undefined) continue;
        statements.push(
          db
            .prepare(
              `INSERT INTO i18n_translation (key, lang, source_en, translated_text, is_machine, review_status, reviewer, updated_at)
               VALUES (?, ?, ?, ?, 1, 'pending', NULL, ?)
               ON CONFLICT (key, lang) DO UPDATE SET
                 source_en = excluded.source_en,
                 translated_text = excluded.translated_text,
                 is_machine = 1,
                 review_status = 'pending',
                 reviewer = NULL,
                 updated_at = excluded.updated_at
               WHERE i18n_translation.review_status <> 'approved'`,
            )
            .bind(item.key, targetLang, item.sourceEn, tr.translatedText, nowIso),
        );
      }

      used += batchChars;
      statements.push(
        db
          .prepare(
            `INSERT INTO translation_quota (month, chars_used, updated_at) VALUES (?, ?, ?)
             ON CONFLICT (month) DO UPDATE SET chars_used = translation_quota.chars_used + ?, updated_at = excluded.updated_at`,
          )
          .bind(month, batchChars, nowIso, batchChars),
      );

      await db.batch(statements);
      translatedCount += batch.length;
    }
  }

  await db
    .prepare(
      'INSERT INTO fetch_log (source, status, rows_ok, rows_skipped, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .bind('translate:v2', 'ok', translatedCount, 0, `chars=${String(totalChars)}`, nowIso)
    .run();

  return {
    status: 'ok',
    translatedCount,
    charsRequested: totalChars,
    charsUsedMonth: used,
    monthlyLimit: MONTHLY_CHAR_LIMIT,
  };
}

/**
 * Optional Gemini API helper for drafting longer Telugu/Hindi place summaries from PUBLIC English text only.
 * Strictly OFF by default (`FLAG_GEMINI_SUMMARIES === 'enabled'` required). Never send user input.
 */
export async function draftPublicPlaceSummary(
  env: TranslateEnv,
  publicEnglishText: string,
  targetLang: TargetLang,
  fetcher: typeof fetch = fetch,
): Promise<string | null> {
  if (!envFlags(env).isEnabled('gemini-summaries')) return null;
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (apiKey === undefined || apiKey === '' || publicEnglishText.trim() === '') return null;
  const languageName = targetLang === 'te' ? 'Telugu' : 'Hindi';
  const response = await fetcher(`${GEMINI_URL}?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            {
              text: `Summarize this public pilgrim place description in clear, simple ${languageName} (2-3 sentences). Output only the ${languageName} summary:\n\n${publicEnglishText.slice(0, 2000)}`,
            },
          ],
        },
      ],
    }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) return null;
  const body = await response.json<{
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  }>();
  return body.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? null;
}

export interface MergedTranslationEntry {
  readonly key: string;
  readonly lang: TargetLang;
  readonly text: string;
  readonly isMachine: boolean;
  readonly reviewStatus: 'pending' | 'approved';
}

/** Merges D1 translations with Sheet overrides winning over machine translations. */
export async function listEffectiveTranslations(
  db: D1Database,
): Promise<readonly MergedTranslationEntry[]> {
  const [{ results: machineRows }, { results: overrideRows }] = await Promise.all([
    db
      .prepare('SELECT key, lang, translated_text, is_machine, review_status FROM i18n_translation')
      .all<{
        key: string;
        lang: TargetLang;
        translated_text: string;
        is_machine: number;
        review_status: 'pending' | 'approved';
      }>(),
    db
      .prepare('SELECT key, lang, text FROM translations_override')
      .all<{ key: string; lang: TargetLang; text: string }>(),
  ]);

  const merged = new Map<string, MergedTranslationEntry>();
  for (const row of machineRows) {
    merged.set(`${row.key}|${row.lang}`, {
      key: row.key,
      lang: row.lang,
      text: row.translated_text,
      isMachine: row.is_machine === 1 && row.review_status !== 'approved',
      reviewStatus: row.review_status,
    });
  }
  // Sheet translations_override always wins over machine output and counts as approved.
  for (const row of overrideRows) {
    merged.set(`${row.key}|${row.lang}`, {
      key: row.key,
      lang: row.lang,
      text: row.text,
      isMachine: false,
      reviewStatus: 'approved',
    });
  }
  return [...merged.values()];
}
