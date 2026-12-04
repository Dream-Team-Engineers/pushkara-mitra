import { z } from 'zod';
import { sha256Hex } from '../db/ids';
import { envFlags } from '../flags';
import { noticeRowSchema, syncAllSheets, type SheetsSyncEnv } from '../google/sheets';
import {
  currentMonthKey,
  findMissingTranslations,
  getMonthlyCharsUsed,
  listEffectiveTranslations,
  MONTHLY_CHAR_LIMIT,
  translateMissingStrings,
  type TranslateEnv,
} from '../google/translate';
import { YOUTUBE_CACHE_MAX_AGE_MS, type YouTubeEnv } from '../google/youtube';
import { enqueueAlertPush, type PushQueueMessage } from '../push/queue';
import type { WebPushEnv } from '../push/webPush';

/**
 * Public D1-cached CMS routes, optional YouTube list, admin notice/translate/sync routes,
 * and admin-only `/api/health` view of fetch_log & quota counters.
 */
const NO_STORE = { 'Cache-Control': 'no-store' } as const;
const PUBLIC_CACHE = { 'Cache-Control': 'public, max-age=300' } as const;

export interface CmsEnv extends SheetsSyncEnv, TranslateEnv, WebPushEnv, YouTubeEnv {
  readonly ADMIN_TOKEN?: string | undefined;
  readonly PUSH_QUEUE?: Queue<PushQueueMessage> | undefined;
}

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function requireAdminToken(request: Request, env: CmsEnv): Promise<Response | null> {
  const expected = env.ADMIN_TOKEN?.trim();
  if (expected === undefined || expected === '') {
    return Response.json(
      { error: { code: 'UNAVAILABLE', message: 'Admin endpoint not configured.' } },
      { status: 503, headers: NO_STORE },
    );
  }
  const auth = request.headers.get('Authorization') ?? '';
  const given = auth.startsWith('Bearer ') ? auth.slice('Bearer '.length).trim() : '';
  const matches =
    given !== '' &&
    sameText(await sha256Hex(`admin.v1|${given}`), await sha256Hex(`admin.v1|${expected}`));
  if (!matches) {
    return Response.json(
      { error: { code: 'UNAUTHORIZED', message: 'Valid ADMIN_TOKEN required.' } },
      { status: 401, headers: { ...NO_STORE, 'WWW-Authenticate': 'Bearer' } },
    );
  }
  return null;
}

const adminNoticeSchema = noticeRowSchema.extend({
  notify: z.boolean().optional(),
});

const adminTranslateSchema = z.object({
  curatedStrings: z
    .array(
      z.object({
        key: z.string().trim().min(1).max(120),
        en: z.string().trim().min(1).max(2000),
      }),
    )
    .max(1000)
    .optional(),
});

export async function handlePublicCms(
  request: Request,
  env: CmsEnv,
  nowMs: number = Date.now(),
): Promise<Response | null> {
  const url = new URL(request.url);
  const { pathname } = url;

  if (pathname === '/api/health') {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    }
    const denied = await requireAdminToken(request, env);
    if (denied !== null) return denied;
    if (env.DB === undefined) {
      return Response.json(
        { error: { code: 'UNAVAILABLE', message: 'Database unavailable.' } },
        { status: 503, headers: NO_STORE },
      );
    }
    const month = currentMonthKey(nowMs);
    const [charsUsed, syncRows, logRows, successRows, pushSubCount] = await Promise.all([
      getMonthlyCharsUsed(env.DB, month),
      env.DB.prepare(
        'SELECT feed, body_hash, last_checked_at, last_changed_at FROM cms_sync_state',
      ).all<{
        feed: string;
        body_hash: string;
        last_checked_at: string;
        last_changed_at: string | null;
      }>(),
      env.DB.prepare(
        'SELECT id, source, status, rows_ok, rows_skipped, detail, created_at FROM fetch_log ORDER BY id DESC LIMIT 25',
      ).all<{
        id: number;
        source: string;
        status: string;
        rows_ok: number;
        rows_skipped: number;
        detail: string | null;
        created_at: string;
      }>(),
      env.DB.prepare(
        `SELECT source, MAX(created_at) AS last_success_at
           FROM fetch_log WHERE status IN ('ok', 'unchanged') GROUP BY source`,
      ).all<{ source: string; last_success_at: string }>(),
      env.DB.prepare('SELECT COUNT(*) AS n FROM push_sub').first<{ n: number }>(),
    ]);
    return Response.json(
      {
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
          sheetsConfigured:
            typeof env.GOOGLE_SHEET_ID === 'string' &&
            env.GOOGLE_SHEET_ID !== '' &&
            typeof env.GOOGLE_SA_JSON === 'string' &&
            env.GOOGLE_SA_JSON !== '',
          translateConfigured:
            typeof env.GOOGLE_TRANSLATE_API_KEY === 'string' && env.GOOGLE_TRANSLATE_API_KEY !== '',
          publicPushEnabled: envFlags(env).isEnabled('public-push'),
          youtubeEnabled: envFlags(env).isEnabled('youtube'),
          geminiEnabled: envFlags(env).isEnabled('gemini-summaries'),
        },
      },
      { headers: NO_STORE },
    );
  }

  if (pathname === '/admin/notice') {
    if (request.method !== 'POST') {
      return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'POST' } });
    }
    const denied = await requireAdminToken(request, env);
    if (denied !== null) return denied;
    if (env.DB === undefined) {
      return Response.json(
        { error: { code: 'UNAVAILABLE', message: 'Database unavailable.' } },
        { status: 503, headers: NO_STORE },
      );
    }
    let raw: unknown;
    try {
      raw = await request.json();
    } catch {
      return Response.json(
        { error: { code: 'INVALID_REQUEST', message: 'Invalid JSON.' } },
        { status: 400, headers: NO_STORE },
      );
    }
    const parsed = adminNoticeSchema.safeParse(raw);
    if (!parsed.success) {
      return Response.json(
        { error: { code: 'INVALID_REQUEST', message: 'Invalid notice fields.' } },
        { status: 400, headers: NO_STORE },
      );
    }
    const row = parsed.data;
    const nowIso = new Date(nowMs).toISOString();
    await env.DB.prepare(
      `INSERT INTO cms_notice (id, title_en, title_te, title_hi, body_en, body_te, body_hi, severity, topic, source, verified_on, active, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           title_en = excluded.title_en,
           title_te = excluded.title_te,
           title_hi = excluded.title_hi,
           body_en = excluded.body_en,
           body_te = excluded.body_te,
           body_hi = excluded.body_hi,
           severity = excluded.severity,
           topic = excluded.topic,
           source = excluded.source,
           verified_on = excluded.verified_on,
           active = excluded.active,
           updated_at = excluded.updated_at`,
    )
      .bind(
        row.id,
        row.title_en,
        row.title_te,
        row.title_hi,
        row.body_en,
        row.body_te,
        row.body_hi,
        row.severity,
        row.topic,
        row.source,
        row.verified_on,
        row.active,
        nowIso,
      )
      .run();

    const shouldNotify =
      row.active === 1 &&
      (row.notify === true || row.severity === 'severe' || row.severity === 'extreme');
    const push = shouldNotify
      ? await enqueueAlertPush(
          env.DB,
          env.PUSH_QUEUE,
          env,
          {
            topics: [row.topic],
            severity: row.severity,
            url: '/#/alerts',
            localized: {
              en: { title: row.title_en, body: row.body_en },
              te: {
                title: row.title_te ?? row.title_en,
                body: row.body_te ?? row.body_en,
              },
              hi: {
                title: row.title_hi ?? row.title_en,
                body: row.body_hi ?? row.body_en,
              },
            },
          },
          fetch,
          nowMs,
        )
      : { enqueuedBatches: 0, targetedSubscriptions: 0, skippedTopics: [] };

    return Response.json({ ok: true, id: row.id, push }, { status: 201, headers: NO_STORE });
  }

  if (pathname === '/admin/translate') {
    if (request.method !== 'POST') {
      return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'POST' } });
    }
    const denied = await requireAdminToken(request, env);
    if (denied !== null) return denied;
    if (env.DB === undefined) {
      return Response.json(
        { error: { code: 'UNAVAILABLE', message: 'Database unavailable.' } },
        { status: 503, headers: NO_STORE },
      );
    }
    const raw = await request.json().catch(() => ({}));
    const parsed = adminTranslateSchema.safeParse(raw);
    if (!parsed.success) {
      return Response.json(
        { error: { code: 'INVALID_REQUEST', message: 'Invalid translate payload.' } },
        { status: 400, headers: NO_STORE },
      );
    }
    const candidates = await findMissingTranslations(env.DB, parsed.data.curatedStrings ?? []);
    const result = await translateMissingStrings(env, candidates, fetch, nowMs);
    const status = result.status === 'quota_blocked' ? 429 : result.status === 'error' ? 500 : 200;
    return Response.json(result, { status, headers: NO_STORE });
  }

  if (pathname === '/admin/sync-sheets') {
    if (request.method !== 'POST') {
      return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'POST' } });
    }
    const denied = await requireAdminToken(request, env);
    if (denied !== null) return denied;
    const res = await syncAllSheets(env, fetch, nowMs);
    return Response.json(res, { status: res.status === 'error' ? 502 : 200, headers: NO_STORE });
  }

  if (pathname.startsWith('/api/public/cms/') || pathname === '/api/public/videos') {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    }
    if (env.DB === undefined) {
      return Response.json({ items: [] }, { headers: PUBLIC_CACHE });
    }

    if (pathname === '/api/public/cms/notices') {
      const [{ results }, translations] = await Promise.all([
        env.DB.prepare(
          'SELECT id, title_en, title_te, title_hi, body_en, body_te, body_hi, severity, topic, source, verified_on, updated_at FROM cms_notice WHERE active = 1 ORDER BY verified_on DESC, updated_at DESC LIMIT 50',
        ).all<{
          id: string;
          title_en: string;
          title_te: string | null;
          title_hi: string | null;
          body_en: string;
          body_te: string | null;
          body_hi: string | null;
          severity: string;
          topic: string;
          source: string;
          verified_on: string;
          updated_at: string;
        }>(),
        listEffectiveTranslations(env.DB),
      ]);
      const trMap = new Map(translations.map((t) => [`${t.key}|${t.lang}`, t]));
      const items = results.map((r) => {
        const teTitleTr = trMap.get(`notice.${r.id}.title|te`);
        const hiTitleTr = trMap.get(`notice.${r.id}.title|hi`);
        const teBodyTr = trMap.get(`notice.${r.id}.body|te`);
        const hiBodyTr = trMap.get(`notice.${r.id}.body|hi`);
        return {
          id: r.id,
          title: {
            en: r.title_en,
            te: teTitleTr?.text ?? r.title_te ?? r.title_en,
            hi: hiTitleTr?.text ?? r.title_hi ?? r.title_en,
          },
          body: {
            en: r.body_en,
            te: teBodyTr?.text ?? r.body_te ?? r.body_en,
            hi: hiBodyTr?.text ?? r.body_hi ?? r.body_en,
          },
          isMachine: {
            te:
              r.title_te === null &&
              (teTitleTr?.isMachine === true || teBodyTr?.isMachine === true),
            hi:
              r.title_hi === null &&
              (hiTitleTr?.isMachine === true || hiBodyTr?.isMachine === true),
          },
          severity: r.severity,
          topic: r.topic,
          source: r.source,
          verifiedOn: r.verified_on,
          updatedAt: r.updated_at,
        };
      });
      return Response.json({ kind: 'notices', items }, { headers: PUBLIC_CACHE });
    }

    if (pathname === '/api/public/cms/timetables') {
      const mode = url.searchParams.get('mode');
      const { results } =
        mode === 'train' || mode === 'bus' || mode === 'flight'
          ? await env.DB.prepare(
              'SELECT id, mode, service_no, name_en, name_te, name_hi, origin, destination, departs, arrives, frequency, verified_on, source FROM cms_timetable WHERE mode = ? ORDER BY departs, id',
            )
              .bind(mode)
              .all()
          : await env.DB.prepare(
              'SELECT id, mode, service_no, name_en, name_te, name_hi, origin, destination, departs, arrives, frequency, verified_on, source FROM cms_timetable ORDER BY mode, departs, id',
            ).all();
      return Response.json({ kind: 'timetables', items: results }, { headers: PUBLIC_CACHE });
    }

    if (pathname === '/api/public/cms/darshan') {
      const { results } = await env.DB.prepare(
        'SELECT id, temple_or_ghat, slot_name_en, slot_name_te, slot_name_hi, start_time, end_time, days, notes_en, notes_te, notes_hi, verified_on, source FROM cms_darshan_timing ORDER BY start_time, id',
      ).all();
      return Response.json({ kind: 'darshan', items: results }, { headers: PUBLIC_CACHE });
    }

    if (pathname === '/api/public/cms/translations') {
      const items = await listEffectiveTranslations(env.DB);
      return Response.json({ kind: 'translations', items }, { headers: PUBLIC_CACHE });
    }

    if (pathname === '/api/public/videos') {
      if (!envFlags(env).isEnabled('youtube')) {
        return Response.json(
          { error: { code: 'CONTENT_UNAVAILABLE', message: 'Videos are disabled.' } },
          { status: 404, headers: NO_STORE },
        );
      }
      const cutoffIso = new Date(nowMs - YOUTUBE_CACHE_MAX_AGE_MS).toISOString();
      const { results } = await env.DB.prepare(
        'SELECT id, title, published_at, channel_title, fetched_at FROM youtube_video WHERE fetched_at >= ? ORDER BY published_at DESC LIMIT 25',
      )
        .bind(cutoffIso)
        .all();
      return Response.json({ kind: 'videos', items: results }, { headers: PUBLIC_CACHE });
    }
  }

  return null;
}
