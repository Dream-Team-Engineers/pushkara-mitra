import { describe, expect, it } from 'vitest';
import type { Store, Stored } from '../../src/http/edgeCache';
import {
  handlePublicRiver,
  parseRiverFeed,
  statusFor,
  validFeedUrl,
  type RiverFetcher,
  type RiverReading,
} from '../../src/routes/river';

const NOW = Date.parse('2026-12-03T06:00:00Z');
const HOUR = 60 * 60 * 1000;

/** Synthetic readings shaped like the feed contract; the numbers are made up for the test. */
const station = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 'rajahmundry',
  levelM: 14.1,
  warningM: 17.5,
  dangerM: 19.5,
  trend: 'rising',
  observedAt: '2026-12-03T03:00:00Z',
  ...over,
});
const feed = (...stations: Record<string, unknown>[]): unknown => ({ stations });

const ENV = { FLAG_RIVER: 'enabled', RIVER_FEED_URL: 'https://feed.example.org/river.json' };
const url = (query = ''): URL => new URL(`https://pushkaramitra.app/api/public/river${query}`);
const okFetcher =
  (body: unknown, calls: { url: string; init: RequestInit }[] = []): RiverFetcher =>
  (input, init) => {
    calls.push({ url: input, init });
    return Promise.resolve(Response.json(body));
  };
const failing: RiverFetcher = () => Promise.reject(new Error('network down'));

function testStore(initial: Stored<readonly RiverReading[]> | null = null) {
  let held = initial;
  const store: Store<readonly RiverReading[]> = {
    read: () => Promise.resolve(held),
    write: (entry) => {
      held = entry;
      return Promise.resolve();
    },
  };
  return { store, get: () => held };
}

describe('statusFor', () => {
  it('uses the gauge thresholds: normal, rising from warning, high from danger', () => {
    expect(statusFor(10, 17.5, 19.5)).toBe('low');
    expect(statusFor(17.49, 17.5, 19.5)).toBe('low');
    expect(statusFor(17.5, 17.5, 19.5)).toBe('moderate');
    expect(statusFor(19.49, 17.5, 19.5)).toBe('moderate');
    expect(statusFor(19.5, 17.5, 19.5)).toBe('high');
  });
});

describe('validFeedUrl', () => {
  it('accepts a plain https address only', () => {
    expect(validFeedUrl('https://feed.example.org/river.json')).toBe(true);
    expect(validFeedUrl('http://feed.example.org/river.json')).toBe(false);
    expect(validFeedUrl('https://user:pw@feed.example.org/x')).toBe(false);
    expect(validFeedUrl('not a url')).toBe(false);
    expect(validFeedUrl(undefined)).toBe(false);
    expect(validFeedUrl('')).toBe(false);
  });
});

describe('parseRiverFeed', () => {
  it('keeps both stations in a fixed order, rounded, with a level word', () => {
    const items = parseRiverFeed(
      feed(
        station({ id: 'dowleswaram', levelM: 16.123, warningM: 14.25, dangerM: 16.08 }),
        station({ levelM: 14.126 }),
      ),
      NOW,
    );
    expect(items.map((item) => item.id)).toEqual(['rajahmundry', 'dowleswaram']);
    expect(items[0]).toEqual({
      id: 'rajahmundry',
      name: 'Rajahmundry (Godavari)',
      levelM: 14.13,
      warningM: 17.5,
      dangerM: 19.5,
      trend: 'rising',
      observedAt: '2026-12-03T03:00:00.000Z',
      status: 'low',
    });
    expect(items[1]?.status).toBe('high');
  });

  it('passes on nothing but the known fields and ignores unknown stations and repeats', () => {
    const items = parseRiverFeed(
      feed(station({ note: 'x', phone: '123' }), station({ levelM: 18 }), station({ id: 'other' })),
      NOW,
    );
    expect(items).toHaveLength(1);
    expect(Object.keys(items[0] ?? {}).sort()).toEqual(
      ['dangerM', 'id', 'levelM', 'name', 'observedAt', 'status', 'trend', 'warningM'].sort(),
    );
    expect(items[0]?.levelM).toBe(14.1);
  });

  it('drops stale, future-dated and impossible readings', () => {
    const stale = new Date(NOW - 13 * HOUR).toISOString();
    const future = new Date(NOW + HOUR).toISOString();
    expect(parseRiverFeed(feed(station({ observedAt: stale })), NOW)).toEqual([]);
    expect(parseRiverFeed(feed(station({ observedAt: future })), NOW)).toEqual([]);
    expect(parseRiverFeed(feed(station({ levelM: 400 })), NOW)).toEqual([]);
    expect(parseRiverFeed(feed(station({ dangerM: 10 })), NOW)).toEqual([]);
    expect(parseRiverFeed(feed(station({ levelM: '14' })), NOW)).toEqual([]);
    expect(parseRiverFeed(feed(station({ observedAt: 'soon' })), NOW)).toEqual([]);
  });

  it('turns an unknown trend into null and refuses a malformed body', () => {
    expect(parseRiverFeed(feed(station({ trend: 'sideways' })), NOW)[0]?.trend).toBeNull();
    expect(parseRiverFeed(null, NOW)).toEqual([]);
    expect(parseRiverFeed({ stations: 'x' }, NOW)).toEqual([]);
    expect(parseRiverFeed({}, NOW)).toEqual([]);
  });
});

describe('handlePublicRiver', () => {
  it('answers 404 until the flag and a https feed address are both set', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetcher = okFetcher(feed(station()), calls);
    for (const env of [
      {},
      { FLAG_RIVER: 'enabled' },
      { RIVER_FEED_URL: ENV.RIVER_FEED_URL },
      { FLAG_RIVER: 'on', RIVER_FEED_URL: ENV.RIVER_FEED_URL },
      { FLAG_RIVER: 'enabled', RIVER_FEED_URL: 'http://feed.example.org/river.json' },
    ]) {
      const response = await handlePublicRiver(url(), env, fetcher, null, () => NOW);
      expect(response.status).toBe(404);
    }
    expect(calls).toHaveLength(0);
  });

  it('rejects any query string and never forwards user input upstream', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const response = await handlePublicRiver(
      url('?station=x'),
      ENV,
      okFetcher(feed(station()), calls),
      null,
      () => NOW,
    );
    expect(response.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it('fetches the owner feed, answers with readings and keeps them for 15 minutes', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const held = testStore();
    const response = await handlePublicRiver(
      url(),
      ENV,
      okFetcher(feed(station()), calls),
      held.store,
      () => NOW,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=900');
    const body = await response.json<{ kind: string; items: RiverReading[] }>();
    expect(body.kind).toBe('river');
    expect(body.items).toHaveLength(1);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(ENV.RIVER_FEED_URL);
    expect(calls[0]?.init.redirect).toBe('error');
    expect(held.get()?.freshUntil).toBe(NOW + 15 * 60 * 1000);

    // A second request inside the window is served from memory without asking again.
    const again = await handlePublicRiver(url(), ENV, failing, held.store, () => NOW + 60_000);
    expect(again.status).toBe(200);
  });

  it('serves the last good readings through a short outage, then gives up', async () => {
    const held = testStore();
    await handlePublicRiver(url(), ENV, okFetcher(feed(station())), held.store, () => NOW);
    const later = NOW + 30 * 60 * 1000;
    const covered = await handlePublicRiver(url(), ENV, failing, held.store, () => later);
    expect(covered.status).toBe(200);
    // The reading was taken at 03:00; eleven hours on it still counts, thirteen hours on it does not.
    const elevenHours = NOW + 8 * HOUR;
    const stillThere = await handlePublicRiver(url(), ENV, failing, held.store, () => elevenHours);
    expect(stillThere.status).toBe(200);
    const gone = await handlePublicRiver(url(), ENV, failing, held.store, () => NOW + 10 * HOUR);
    expect(gone.status).toBe(404);
  });

  it('answers 404 when the feed has nothing fresh, errors, or is not JSON', async () => {
    const stale = feed(station({ observedAt: new Date(NOW - 20 * HOUR).toISOString() }));
    expect((await handlePublicRiver(url(), ENV, okFetcher(stale), null, () => NOW)).status).toBe(
      404,
    );
    expect(
      (
        await handlePublicRiver(
          url(),
          ENV,
          () => Promise.resolve(new Response('no', { status: 500 })),
          null,
          () => NOW,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await handlePublicRiver(
          url(),
          ENV,
          () => Promise.resolve(new Response('<html>')),
          null,
          () => NOW,
        )
      ).status,
    ).toBe(404);
    expect((await handlePublicRiver(url(), ENV, failing, null, () => NOW)).status).toBe(404);
  });
});
