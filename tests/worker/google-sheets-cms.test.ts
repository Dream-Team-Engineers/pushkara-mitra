import { env } from 'cloudflare:test';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import freebiesMigration from '../../migrations/0012_google_freebies.sql?raw';
import {
  clearTokenCache,
  createSignedJwt,
  getGoogleAccessToken,
  SHEETS_READONLY_SCOPE,
} from '../../src/google/auth';
import { contentHealth } from '../../src/db/adminContent';
import { handleCmsAdmin, handlePublicCms } from '../../src/routes/cms';
import {
  noticeRowSchema,
  parseSheetRows,
  syncNoticesFromSheets,
  syncTimetablesFromSheets,
} from '../../src/google/sheets';
import {
  currentMonthKey,
  findMissingTranslations,
  getMonthlyCharsUsed,
  listEffectiveTranslations,
  MONTHLY_CHAR_LIMIT,
  translateMissingStrings,
} from '../../src/google/translate';
import { syncYouTubePlaylist, YOUTUBE_CACHE_MAX_AGE_MS } from '../../src/google/youtube';
import worker from '../../src/index';

const DB = (env as unknown as { DB: D1Database }).DB;
const NOW = 1_800_000_000_000;

beforeAll(async () => {
  for (const statement of freebiesMigration.split(/;\s*\n\s*\n/)) {
    const sql = statement.trim();
    if (sql !== '') await DB.prepare(sql).run();
  }
});

beforeEach(async () => {
  clearTokenCache();
  await DB.batch([
    DB.prepare('DELETE FROM cms_notice'),
    DB.prepare('DELETE FROM cms_timetable'),
    DB.prepare('DELETE FROM cms_darshan_timing'),
    DB.prepare('DELETE FROM translations_override'),
    DB.prepare('DELETE FROM i18n_translation'),
    DB.prepare('DELETE FROM translation_quota'),
    DB.prepare('DELETE FROM cms_sync_state'),
    DB.prepare('DELETE FROM fetch_log'),
    DB.prepare('DELETE FROM youtube_video'),
  ]);
});

async function generateTestServiceAccount(): Promise<{ saJson: string; publicKey: CryptoKey }> {
  const pair = (await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;
  const pkcs8 = new Uint8Array(
    (await crypto.subtle.exportKey('pkcs8', pair.privateKey)) as ArrayBuffer,
  );
  let bin = '';
  for (const b of pkcs8) bin += String.fromCharCode(b);
  const b64 = btoa(bin);
  const pem = `-----BEGIN PRIVATE KEY-----\n${b64}\n-----END PRIVATE KEY-----`;
  return {
    saJson: JSON.stringify({
      client_email: 'sheets-reader@pushkara-test.iam.gserviceaccount.com',
      private_key: pem,
    }),
    publicKey: pair.publicKey,
  };
}

describe('Google service account JWT and token cache', () => {
  it('signs a verifiable RS256 JWT and caches the OAuth token for ~50 minutes', async () => {
    const { saJson, publicKey } = await generateTestServiceAccount();
    const sa = JSON.parse(saJson) as { client_email: string; private_key: string };
    const jwt = await createSignedJwt(sa, SHEETS_READONLY_SCOPE, 1_800_000_000);
    const parts = jwt.split('.');
    expect(parts).toHaveLength(3);

    const [head = '', body = '', sig = ''] = parts;
    const unb64 = (s: string) => {
      const p = s
        .replaceAll('-', '+')
        .replaceAll('_', '/')
        .padEnd(Math.ceil(s.length / 4) * 4, '=');
      const bin = atob(p);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    };
    const valid = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      publicKey,
      unb64(sig),
      new TextEncoder().encode(`${head}.${body}`),
    );
    expect(valid).toBe(true);

    let oauthCalls = 0;
    const fetcher: typeof fetch = () => {
      oauthCalls++;
      return Promise.resolve(
        Response.json({ access_token: `tok-${String(oauthCalls)}`, expires_in: 3600 }),
      );
    };

    const t1 = await getGoogleAccessToken(saJson, SHEETS_READONLY_SCOPE, fetcher, NOW);
    const t2 = await getGoogleAccessToken(
      saJson,
      SHEETS_READONLY_SCOPE,
      fetcher,
      NOW + 30 * 60_000,
    );
    const t3 = await getGoogleAccessToken(
      saJson,
      SHEETS_READONLY_SCOPE,
      fetcher,
      NOW + 51 * 60_000,
    );
    expect(t1).toBe('tok-1');
    expect(t2).toBe('tok-1');
    expect(t3).toBe('tok-2');
    expect(oauthCalls).toBe(2);
  });
});

describe('Google Sheets CMS pull, zod validation, and ETag change detection', () => {
  it('validates rows with zod, skips invalid rows, logs to fetch_log, and skips unchanged hashes', async () => {
    const { saJson } = await generateTestServiceAccount();
    const parsed = parseSheetRows(
      [
        ['id', 'title_en', 'body_en', 'severity', 'topic', 'source', 'verified_on', 'active'],
        ['n1', 'Shuttle active', 'Buses every 10 min', 'info', 'rjy', 'APSRTC', '2027-06-26', '1'],
        ['n2', '', 'Missing title', 'info', 'rjy', 'APSRTC', '2027-06-26', '1'],
        ['n3', 'Bad date', 'Body', 'severe', 'all', 'Collector', '2027-02-30', '1'],
      ],
      noticeRowSchema,
    );
    expect(parsed.valid).toHaveLength(1);
    expect(parsed.skipped).toHaveLength(2);

    const sheetPayload = JSON.stringify({
      valueRanges: [
        {
          range: 'notices!A1:H4',
          values: [
            ['id', 'title_en', 'body_en', 'severity', 'topic', 'source', 'verified_on', 'active'],
            [
              'n1',
              'Shuttle active',
              'Buses every 10 min',
              'info',
              'rjy',
              'APSRTC',
              '2027-06-26',
              '1',
            ],
            ['n-bad', 'Missing verified_on', 'Body', 'info', 'rjy', 'APSRTC', 'not-a-date', '1'],
          ],
        },
      ],
    });

    let sheetFetches = 0;
    const fetcher: typeof fetch = (url) => {
      const target = typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
      if (target.includes('oauth2.googleapis.com')) {
        return Promise.resolve(Response.json({ access_token: 'sheet-tok', expires_in: 3600 }));
      }
      sheetFetches++;
      return Promise.resolve(new Response(sheetPayload, { status: 200 }));
    };

    const syncEnv = { DB, GOOGLE_SA_JSON: saJson, GOOGLE_SHEET_ID: 'sheet-123' };
    const first = await syncNoticesFromSheets(syncEnv, fetcher, NOW);
    expect(first.status).toBe('partial');
    expect(first.rowsOk).toBe(1);
    expect(first.rowsSkipped).toBe(1);

    const rows = await DB.prepare('SELECT id, title_en, topic, verified_on FROM cms_notice').all();
    expect(rows.results).toHaveLength(1);
    expect(rows.results[0]).toMatchObject({ id: 'n1', topic: 'rjy', verified_on: '2027-06-26' });

    // Second fetch with identical body skips D1 writes (ETag hash match).
    const second = await syncNoticesFromSheets(syncEnv, fetcher, NOW + 15 * 60_000);
    expect(second.status).toBe('unchanged');
    expect(sheetFetches).toBe(2);

    // Fetch failure keeps last good D1 data intact.
    const failingFetcher: typeof fetch = (url) => {
      const target = typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
      if (target.includes('oauth2.googleapis.com')) {
        return Promise.resolve(Response.json({ access_token: 'sheet-tok', expires_in: 3600 }));
      }
      return Promise.resolve(new Response('upstream error', { status: 503 }));
    };
    const failed = await syncNoticesFromSheets(syncEnv, failingFetcher, NOW + 30 * 60_000);
    expect(failed.status).toBe('error');
    const stillThere = await DB.prepare('SELECT COUNT(*) AS n FROM cms_notice').first<{
      n: number;
    }>();
    expect(stillThere?.n).toBe(1);

    const logs = await DB.prepare('SELECT status FROM fetch_log ORDER BY id').all<{
      status: string;
    }>();
    expect(logs.results.map((r) => r.status)).toEqual(['partial', 'unchanged', 'error']);
  });

  it('syncs timetables, darshan timings, and translation overrides atomically', async () => {
    const { saJson } = await generateTestServiceAccount();
    const payload = JSON.stringify({
      valueRanges: [
        {
          range: 'timetable_train!A1:L2',
          values: [
            [
              'id',
              'service_no',
              'name_en',
              'origin',
              'destination',
              'departs',
              'arrives',
              'verified_on',
              'source',
            ],
            [
              'tr1',
              '07401',
              'Godavari Pushkar Special',
              'SC',
              'RJY',
              '06:00',
              '11:30',
              '2027-06-25',
              'SCR',
            ],
          ],
        },
        {
          range: 'timetable_bus!A1:L2',
          values: [
            [
              'id',
              'service_no',
              'name_en',
              'origin',
              'destination',
              'departs',
              'arrives',
              'verified_on',
              'source',
            ],
            [
              'bs1',
              'AP-101',
              'Rajahmundry Shuttle',
              'RJY Bus Stand',
              'Pushkar Ghat',
              '05:00',
              '05:25',
              '2027-06-25',
              'APSRTC',
            ],
          ],
        },
        {
          range: 'timetable_flight!A1:L1',
          values: [
            [
              'id',
              'service_no',
              'name_en',
              'origin',
              'destination',
              'departs',
              'arrives',
              'verified_on',
              'source',
            ],
          ],
        },
        {
          range: 'darshan_timings!A1:M2',
          values: [
            [
              'id',
              'temple_or_ghat',
              'slot_name_en',
              'start_time',
              'end_time',
              'days',
              'verified_on',
              'source',
            ],
            [
              'd1',
              'Kotilingeswara Swami',
              'Suprabhatam',
              '04:30',
              '05:30',
              'daily',
              '2027-06-25',
              'Endowments',
            ],
          ],
        },
        {
          range: 'translations_override!A1:E2',
          values: [
            ['key', 'lang', 'text', 'reviewer', 'verified_on'],
            ['notice.n1.title', 'te', 'మానవ సమీక్షించిన శీర్షిక', 'gkmraju', '2027-06-25'],
          ],
        },
      ],
    });
    const fetcher: typeof fetch = (url) => {
      const target = typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
      if (target.includes('oauth2.googleapis.com')) {
        return Promise.resolve(Response.json({ access_token: 'tok', expires_in: 3600 }));
      }
      return Promise.resolve(new Response(payload, { status: 200 }));
    };
    const res = await syncTimetablesFromSheets(
      { DB, GOOGLE_SA_JSON: saJson, GOOGLE_SHEET_ID: 'sheet-123' },
      fetcher,
      NOW,
    );
    expect(res.status).toBe('ok');
    expect(res.rowsOk).toBe(4);
  });
});

describe('Build-time Cloud Translation v2 & 400,000 char budget guard', () => {
  it('batches <= 100 strings, marks is_machine=1 pending, lets overrides win, and blocks > 400,000 chars', async () => {
    const candidates = Array.from({ length: 120 }, (_, i) => ({
      key: `k.${String(i)}`,
      sourceEn: `Notice text ${String(i)}`,
      targetLang: 'te' as const,
    }));

    const batchSizes: number[] = [];
    const fetcher: typeof fetch = (_url, init) => {
      const rawBody = typeof init?.body === 'string' ? init.body : '';
      const body = JSON.parse(rawBody) as { q: string[]; target: string };
      batchSizes.push(body.q.length);
      return Promise.resolve(
        Response.json({
          data: { translations: body.q.map((s) => ({ translatedText: `[te] ${s}` })) },
        }),
      );
    };

    const res = await translateMissingStrings(
      { DB, GOOGLE_TRANSLATE_API_KEY: 'translate-key' },
      candidates,
      fetcher,
      NOW,
    );
    expect(res.status).toBe('ok');
    expect(res.translatedCount).toBe(120);
    expect(batchSizes).toEqual([100, 20]);

    // Insert a human override for k.0 and verify override wins over machine translation.
    await DB.prepare(
      `INSERT INTO translations_override (key, lang, text, reviewer, verified_on, updated_at)
       VALUES ('k.0', 'te', 'సవరించిన తెలుగు', 'reviewer1', '2027-06-25', '2027-06-25T00:00:00.000Z')`,
    ).run();

    const effective = await listEffectiveTranslations(DB);
    const k0 = effective.find((e) => e.key === 'k.0' && e.lang === 'te');
    const k1 = effective.find((e) => e.key === 'k.1' && e.lang === 'te');
    expect(k0).toMatchObject({ text: 'సవరించిన తెలుగు', isMachine: false, reviewStatus: 'approved' });
    expect(k1).toMatchObject({ isMachine: true, reviewStatus: 'pending' });

    // Budget guard: push usage near MONTHLY_CHAR_LIMIT (400,000) and verify API is NOT called.
    const month = currentMonthKey(NOW);
    await DB.prepare('UPDATE translation_quota SET chars_used = ? WHERE month = ?')
      .bind(MONTHLY_CHAR_LIMIT - 5, month)
      .run();

    let calledAfterLimit = false;
    const blocked = await translateMissingStrings(
      { DB, GOOGLE_TRANSLATE_API_KEY: 'translate-key' },
      [{ key: 'k.over', sourceEn: 'Ten chars!', targetLang: 'hi' }],
      () => {
        calledAfterLimit = true;
        return Promise.resolve(new Response('{}'));
      },
      NOW,
    );
    expect(blocked.status).toBe('quota_blocked');
    expect(calledAfterLimit).toBe(false);
    expect(await getMonthlyCharsUsed(DB, month)).toBe(MONTHLY_CHAR_LIMIT - 5);

    const missing = await findMissingTranslations(DB, [{ key: 'k.1', en: 'Notice text 1' }]);
    // k.1 already has 'te' in i18n_translation, so only 'hi' is missing.
    expect(missing.map((m) => `${m.key}|${m.targetLang}`)).toEqual(['k.1|hi']);
  });
});

describe('Content health, unmounted staff routes and YouTube 30-day cache', () => {
  const noticeBody = JSON.stringify({
    id: 'adm-1',
    title_en: 'River bathing safe at Pushkar Ghat',
    body_en: 'Normal flow reported.',
    severity: 'info',
    topic: 'rjy',
    source: 'Control Room',
    verified_on: '2027-06-26',
  });
  const post = (path: string, init: RequestInit = {}) =>
    handleCmsAdmin(
      new Request(`https://example.test${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: noticeBody,
        ...init,
      }),
      { DB },
    );

  it('does not route any staff path on the public Worker', async () => {
    const health = await worker.fetch(new Request('https://example.test/api/health'), { DB });
    expect(health.status).toBe(404);
    const notice = await worker.fetch(
      new Request('https://example.test/admin/notice', { method: 'POST', body: noticeBody }),
      { DB },
    );
    expect(notice.status).toBe(405);
    for (const path of ['/api/health', '/admin/notice', '/admin/translate', '/admin/sync-sheets']) {
      expect(await handlePublicCms(new Request(`https://example.test${path}`), { DB })).toBeNull();
    }
  });

  it('stores a notice through the unmounted handler, serves it publicly, and reports content health with the translation quota', async () => {
    const created = await post('/admin/notice');
    expect(created?.status).toBe(201);

    const pubNotices = await worker.fetch(
      new Request('https://example.test/api/public/cms/notices'),
      { DB },
    );
    expect(pubNotices.status).toBe(200);
    const body = await pubNotices.json<{ items: Array<{ id: string }> }>();
    expect(body.items.map((i) => i.id)).toContain('adm-1');

    const health = (await contentHealth(DB, {}, NOW)) as {
      translationQuota: { limit: number };
      flags: { youtubeEnabled: boolean; sheetsConfigured: boolean };
      recentFetchLog: unknown[];
    };
    expect(health.translationQuota.limit).toBe(400_000);
    expect(health.flags).toMatchObject({ youtubeEnabled: false, sheetsConfigured: false });
    expect(JSON.stringify(health)).not.toMatch(/secret|private|endpoint/i);
  });

  it('refuses cross-site posts and non-JSON notice bodies before touching the database', async () => {
    const crossSite = await post('/admin/notice', {
      headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'cross-site' },
    });
    expect(crossSite?.status).toBe(403);
    const sameSiteOnly = await post('/admin/sync-sheets', {
      headers: { 'Sec-Fetch-Site': 'same-site' },
    });
    expect(sameSiteOnly?.status).toBe(403);
    const notJson = await post('/admin/notice', {
      headers: { 'Content-Type': 'text/plain' },
    });
    expect(notJson?.status).toBe(415);
    const rows = await DB.prepare('SELECT COUNT(*) AS n FROM cms_notice').first<{ n: number }>();
    expect(rows?.n).toBe(0);
  });

  it('keeps YouTube OFF by default and purges cached videos older than 30 days', async () => {
    const offRes = await worker.fetch(new Request('https://example.test/api/public/videos'), {
      DB,
    });
    expect(offRes.status).toBe(404);

    // Insert an old (>30d) row and verify syncYouTubePlaylist prunes it and stores fresh items.
    const oldIso = new Date(NOW - YOUTUBE_CACHE_MAX_AGE_MS - 1000).toISOString();
    await DB.prepare(
      `INSERT INTO youtube_video (id, title, published_at, channel_title, fetched_at)
       VALUES ('oldvideo123', 'Old Video', ?, 'Official', ?)`,
    )
      .bind(oldIso, oldIso)
      .run();

    const syncRes = await syncYouTubePlaylist(
      {
        DB,
        FLAG_YOUTUBE: 'enabled',
        YOUTUBE_API_KEY: 'yt-key',
        OFFICIAL_PLAYLIST_ID: 'PL12345',
      },
      () =>
        Promise.resolve(
          Response.json({
            items: [
              {
                contentDetails: {
                  videoId: 'abcDEF12345',
                  videoPublishedAt: '2027-06-25T10:00:00Z',
                },
                snippet: {
                  title: 'Godavari Aarti Live',
                  publishedAt: '2027-06-25T10:00:00Z',
                  channelTitle: 'AP I&PR',
                },
              },
            ],
          }),
        ),
      NOW,
    );
    expect(syncRes).toEqual({ status: 'ok', videosStored: 1, prunedExpired: 1 });

    const onRes = await worker.fetch(new Request('https://example.test/api/public/videos'), {
      DB,
      FLAG_YOUTUBE: 'enabled',
    });
    expect(onRes.status).toBe(200);
    const ytBody = await onRes.json<{ items: Array<{ id: string }> }>();
    expect(ytBody.items.map((v) => v.id)).toEqual(['abcDEF12345']);
  });
});
