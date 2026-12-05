import { envFlags } from '../flags';
import { listEffectiveTranslations, type TranslateEnv } from '../google/translate';
import { YOUTUBE_CACHE_MAX_AGE_MS, type YouTubeEnv } from '../google/youtube';

/**
 * Public, read-only, D1-cached CMS routes and the optional YouTube list. Content is written only by the
 * scheduled Google Sheet sync (src/google/sheets.ts); there is no write route on any Worker (OQ-058).
 */
const NO_STORE = { 'Cache-Control': 'no-store' } as const;
const PUBLIC_CACHE = { 'Cache-Control': 'public, max-age=300' } as const;

export interface CmsEnv extends TranslateEnv, YouTubeEnv {}

export async function handlePublicCms(
  request: Request,
  env: CmsEnv,
  nowMs: number = Date.now(),
): Promise<Response | null> {
  const url = new URL(request.url);
  const { pathname } = url;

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
