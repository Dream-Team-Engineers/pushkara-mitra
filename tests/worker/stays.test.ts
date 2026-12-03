import { describe, expect, it } from 'vitest';
import type { Store, Stored } from '../../src/http/edgeCache';
import {
  distanceFromGhatKm,
  handlePublicStays,
  parseOverpassStays,
  type LiveStay,
  type StaysFetcher,
} from '../../src/routes/stays';

const NOW = Date.parse('2026-12-03T10:00:00Z');
const OVERPASS_REPLY = {
  elements: [
    {
      type: 'node',
      id: 1,
      lat: 17.01,
      lon: 81.77,
      tags: { name: 'River Bay Resort', tourism: 'hotel', 'addr:street': 'Beach Road' },
    },
    {
      type: 'way',
      id: 2,
      center: { lat: 17.005, lon: 81.775 },
      tags: { name: 'APTDC Haritha Resort', tourism: 'hotel' },
    },
    {
      type: 'node',
      id: 3,
      lat: 17.009,
      lon: 81.768,
      tags: { name: 'Sri Rama Dharmashala', tourism: 'guest_house' },
    },
    {
      type: 'node',
      id: 4,
      lat: 17.009,
      lon: 81.768,
      tags: { name: 'River Bay Resort', tourism: 'hotel' },
    },
    {
      type: 'node',
      id: 5,
      lat: 17.009,
      lon: 81.768,
      tags: { name: 'Ladies Hostel', tourism: 'guest_house' },
    },
  ],
};

describe('parseOverpassStays', () => {
  it('classifies, deduplicates, filters dormitories, and sorts nearest to Pushkar Ghat', () => {
    const stays = parseOverpassStays(OVERPASS_REPLY);
    expect(stays.map((s) => [s.name, s.kind])).toEqual([
      ['Sri Rama Dharmashala', 'dharmashala'],
      ['River Bay Resort', 'hotel'],
      ['APTDC Haritha Resort', 'govt'],
    ]);
    expect(stays[0]?.distanceKm).toBeLessThanOrEqual(stays[2]?.distanceKm ?? 0);
    expect(stays[1]?.area).toBe('Beach Road');
    expect(stays[0]?.mapUrl).toMatch(/^https:\/\/www\.openstreetmap\.org\/\?mlat=/);
    expect(distanceFromGhatKm(17.0084, 81.76695)).toBe(0);
  });
});

describe('GET /api/public/stays', () => {
  const url = new URL('https://pushkaramitra.app/api/public/stays');

  it('tries backup Overpass mirrors and caches for 12h', async () => {
    const calls: string[] = [];
    const fetcher: StaysFetcher = (endpoint) => {
      calls.push(endpoint);
      return calls.length === 1
        ? Promise.resolve(new Response('busy', { status: 502 }))
        : Promise.resolve(Response.json(OVERPASS_REPLY));
    };
    const res = await handlePublicStays(url, fetcher, null, () => NOW, [
      'https://mirror1.example/api',
      'https://mirror2.example/api',
    ]);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toContain('max-age=300');
    expect(calls).toEqual(['https://mirror1.example/api', 'https://mirror2.example/api']);
    const body = await res.json<{ kind: string; items: LiveStay[] }>();
    expect(body.kind).toBe('stays');
    expect(body.items).toHaveLength(3);
  });

  it('rejects query strings and falls back to cached stays during an outage', async () => {
    expect((await handlePublicStays(new URL(`${url.href}?city=rjy`))).status).toBe(400);
    let held: Stored<readonly LiveStay[]> | null = null;
    const store: Store<readonly LiveStay[]> = {
      read: () => Promise.resolve(held),
      write: (entry) => {
        held = entry;
        return Promise.resolve();
      },
    };
    const ok: StaysFetcher = () => Promise.resolve(Response.json(OVERPASS_REPLY));
    await handlePublicStays(url, ok, store, () => NOW, ['https://m.example']);
    const down: StaysFetcher = () => Promise.resolve(new Response('busy', { status: 502 }));
    const fromCache = await handlePublicStays(url, down, store, () => NOW + 60_000, [
      'https://m.example',
    ]);
    expect(fromCache.status).toBe(200);
    const noCache = await handlePublicStays(url, down, null, () => NOW, ['https://m.example']);
    expect(noCache.status).toBe(404);
  });
});
