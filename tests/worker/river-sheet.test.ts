import { env } from 'cloudflare:test';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import freebiesMigration from '../../migrations/0012_google_freebies.sql?raw';
import riverMigration from '../../migrations/0017_river_gauge.sql?raw';
import { clearTokenCache } from '../../src/google/auth';
import { riverGaugeRowSchema, syncRiverFromSheets } from '../../src/google/sheets';
import { handlePublicRiver, readStoredRiver } from '../../src/routes/river';

/**
 * River gauge readings from the CMS Sheet (gap review 11 Dec 2026). The numbers are made up for the
 * test; real rows come from the CWC daily flood bulletin, copied by staff.
 */
const DB = (env as unknown as { DB: D1Database }).DB;
const NOW = Date.parse('2026-12-11T06:00:00Z');
const HEADERS = ['station', 'level_m', 'warning_m', 'danger_m', 'trend', 'observed_at', 'source'];
const URL_RIVER = new URL('https://pushkaramitra.app/api/public/river');

async function apply(sql: string): Promise<void> {
  for (const statement of sql.split(/;\s*\n\s*\n/)) {
    const text = statement
      .split('\n')
      .filter((line) => !line.trim().startsWith('--'))
      .join('\n')
      .trim();
    if (text !== '') await DB.prepare(text).run();
  }
}

async function serviceAccount(): Promise<string> {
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
  return JSON.stringify({
    client_email: 'sheets-reader@pushkara-test.iam.gserviceaccount.com',
    private_key: `-----BEGIN PRIVATE KEY-----\n${btoa(bin)}\n-----END PRIVATE KEY-----`,
  });
}

function sheetFetcher(rows: string[][]): typeof fetch {
  const body = JSON.stringify({
    valueRanges: [{ range: 'river_gauge!A1:G9', values: [HEADERS, ...rows] }],
  });
  return (url) => {
    const target = typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
    if (target.includes('oauth2.googleapis.com')) {
      return Promise.resolve(Response.json({ access_token: 'tok', expires_in: 3600 }));
    }
    expect(target).toContain('river_gauge');
    return Promise.resolve(new Response(body, { status: 200 }));
  };
}

beforeAll(async () => {
  await DB.prepare('DROP TABLE IF EXISTS cms_river_gauge').run();
  const exists = await DB.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'fetch_log'",
  ).first();
  if (exists === null) await apply(freebiesMigration);
  await apply(riverMigration);
});

beforeEach(async () => {
  clearTokenCache();
  await DB.batch([
    DB.prepare('DELETE FROM cms_river_gauge'),
    DB.prepare('DELETE FROM cms_sync_state'),
  ]);
});

describe('river_gauge Sheet rows', () => {
  it('needs a time zone on observed_at and metres for levels', () => {
    const ok = riverGaugeRowSchema.safeParse({
      station: 'Rajahmundry',
      level_m: '14.25',
      warning_m: '17.5',
      danger_m: '19.5',
      observed_at: '2026-12-11T08:00+05:30',
      source: 'CWC daily flood bulletin, 11 Dec 2026',
    });
    expect(ok.success && ok.data).toMatchObject({
      station: 'rajahmundry',
      level_m: 14.25,
      trend: null,
      observed_at: '2026-12-11T02:30:00.000Z',
    });
    const base = {
      station: 'rajahmundry',
      level_m: '14',
      warning_m: '17.5',
      danger_m: '19.5',
      source: 'x',
    };
    expect(
      riverGaugeRowSchema.safeParse({ ...base, observed_at: '2026-12-11T08:00' }).success,
    ).toBe(false);
    expect(
      riverGaugeRowSchema.safeParse({ ...base, observed_at: '2026-12-11T08:00Z', level_m: 'high' })
        .success,
    ).toBe(false);
    expect(
      riverGaugeRowSchema.safeParse({
        ...base,
        observed_at: '2026-12-11T08:00Z',
        station: 'bhadrachalam',
      }).success,
    ).toBe(false);
  });
});

describe('syncRiverFromSheets and the river route', () => {
  it('stores one reading per station and serves fresh ones when the flag is on', async () => {
    const result = await syncRiverFromSheets(
      { DB, GOOGLE_SA_JSON: await serviceAccount(), GOOGLE_SHEET_ID: 'sheet-1' },
      sheetFetcher([
        [
          'rajahmundry',
          '14.2',
          '17.5',
          '19.5',
          'rising',
          '2026-12-11T08:00+05:30',
          'CWC bulletin 11 Dec',
        ],
        [
          'dowleswaram',
          '11.0',
          '13.6',
          '15.2',
          '',
          '2026-12-11T08:00+05:30',
          'CWC bulletin 11 Dec',
        ],
        ['rajahmundry', '99', '17.5', '19.5', '', '2026-12-11T08:00+05:30', 'duplicate'],
        ['dowleswaram', 'n/a', '13.6', '15.2', '', '2026-12-11T08:00+05:30', 'bad level'],
      ]),
      NOW,
    );
    expect(result).toMatchObject({ status: 'partial', rowsOk: 2, rowsSkipped: 2 });

    const items = await readStoredRiver(DB, NOW);
    expect(items.map((i) => [i.id, i.levelM, i.status, i.trend])).toEqual([
      ['rajahmundry', 14.2, 'low', 'rising'],
      ['dowleswaram', 11, 'low', null],
    ]);

    const on = await handlePublicRiver(
      URL_RIVER,
      { FLAG_RIVER: 'enabled' },
      undefined,
      null,
      () => NOW,
      DB,
    );
    expect(on.status).toBe(200);
    const body: { items: unknown[] } = await on.json();
    expect(body.items).toHaveLength(2);

    const off = await handlePublicRiver(URL_RIVER, {}, undefined, null, () => NOW, DB);
    expect(off.status).toBe(404);
  });

  it('stops showing a reading nobody updated within 12 hours', async () => {
    await syncRiverFromSheets(
      { DB, GOOGLE_SA_JSON: await serviceAccount(), GOOGLE_SHEET_ID: 'sheet-1' },
      sheetFetcher([['rajahmundry', '14.2', '17.5', '19.5', '', '2026-12-10T08:00+05:30', 'old']]),
      NOW,
    );
    const res = await handlePublicRiver(
      URL_RIVER,
      { FLAG_RIVER: 'enabled' },
      undefined,
      null,
      () => NOW,
      DB,
    );
    expect(res.status).toBe(404);
  });

  it('answers 404, not an error, when the table is missing', async () => {
    const missing = {
      prepare: () => {
        throw new Error('no such table: cms_river_gauge');
      },
    } as unknown as D1Database;
    expect(await readStoredRiver(missing, NOW)).toEqual([]);
    const res = await handlePublicRiver(
      URL_RIVER,
      { FLAG_RIVER: 'enabled' },
      undefined,
      null,
      () => NOW,
      missing,
    );
    expect(res.status).toBe(404);
  });

  it('prefers the feed address over the Sheet when both exist', async () => {
    let fetched = 0;
    const res = await handlePublicRiver(
      URL_RIVER,
      { FLAG_RIVER: 'enabled', RIVER_FEED_URL: 'https://feed.example.org/river.json' },
      () => {
        fetched += 1;
        return Promise.resolve(new Response('nope', { status: 503 }));
      },
      null,
      () => NOW,
      DB,
    );
    expect(fetched).toBe(1);
    expect(res.status).toBe(404);
  });
});
