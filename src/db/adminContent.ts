import { envFlags } from '../flags';
import { currentMonthKey, getMonthlyCharsUsed, MONTHLY_CHAR_LIMIT } from '../google/translate';

/**
 * Read-only health of the Google content layer for the staff dashboard Worker (ADR 0018): when each feed
 * last worked, the Cloud Translation character budget, and which pieces are switched on. It runs SELECT
 * statements only and never returns a secret, a sheet id, or a push endpoint (only a count).
 */
export interface ContentHealthEnv {
  readonly GOOGLE_SA_JSON?: string | undefined;
  readonly GOOGLE_SHEET_ID?: string | undefined;
  readonly GOOGLE_TRANSLATE_API_KEY?: string | undefined;
  readonly FLAG_PUBLIC_PUSH?: string | undefined;
  readonly FLAG_YOUTUBE?: string | undefined;
  readonly FLAG_GEMINI_SUMMARIES?: string | undefined;
}

const set = (value: string | undefined): boolean => typeof value === 'string' && value !== '';

export async function contentHealth(
  db: D1Database,
  env: ContentHealthEnv,
  nowMs: number,
): Promise<Record<string, unknown>> {
  const month = currentMonthKey(nowMs);
  const [charsUsed, syncRows, logRows, successRows, pushSubCount] = await Promise.all([
    getMonthlyCharsUsed(db, month),
    db.prepare('SELECT feed, body_hash, last_checked_at, last_changed_at FROM cms_sync_state').all<{
      feed: string;
      body_hash: string;
      last_checked_at: string;
      last_changed_at: string | null;
    }>(),
    db
      .prepare(
        'SELECT id, source, status, rows_ok, rows_skipped, detail, created_at FROM fetch_log ORDER BY id DESC LIMIT 25',
      )
      .all<{
        id: number;
        source: string;
        status: string;
        rows_ok: number;
        rows_skipped: number;
        detail: string | null;
        created_at: string;
      }>(),
    db
      .prepare(
        `SELECT source, MAX(created_at) AS last_success_at
           FROM fetch_log WHERE status IN ('ok', 'unchanged') GROUP BY source`,
      )
      .all<{ source: string; last_success_at: string }>(),
    db.prepare('SELECT COUNT(*) AS n FROM push_sub').first<{ n: number }>(),
  ]);
  return {
    status: 'ok',
    month,
    translationQuota: {
      charsUsed,
      limit: MONTHLY_CHAR_LIMIT,
      remaining: Math.max(0, MONTHLY_CHAR_LIMIT - charsUsed),
    },
    lastSuccessBySource: Object.fromEntries(
      successRows.results.map((r) => [r.source, r.last_success_at]),
    ),
    syncState: syncRows.results,
    recentFetchLog: logRows.results,
    pushSubscriptions: pushSubCount?.n ?? 0,
    flags: {
      sheetsConfigured: set(env.GOOGLE_SHEET_ID) && set(env.GOOGLE_SA_JSON),
      translateConfigured: set(env.GOOGLE_TRANSLATE_API_KEY),
      publicPushEnabled: envFlags(env).isEnabled('public-push'),
      youtubeEnabled: envFlags(env).isEnabled('youtube'),
      geminiEnabled: envFlags(env).isEnabled('gemini-summaries'),
    },
  };
}
