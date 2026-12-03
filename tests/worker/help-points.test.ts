import { describe, expect, it } from 'vitest';
import type { Store, Stored } from '../../src/http/edgeCache';
import {
  handlePublicHelpPoints,
  parseOverpassHelpPoints,
  type HelpPointsFetcher,
  type LiveHelpPoint,
} from '../../src/routes/helpPoints';

const NOW = Date.parse('2026-12-03T10:00:00Z');
const REPLY = {
  elements: [
    {
      type: 'node',
      id: 1,
      lat: 16.9937,
      lon: 81.7765,
      tags: { amenity: 'hospital', name: 'Aruna Hospital', 'addr:street': 'Main Road' },
    },
    {
      type: 'way',
      id: 2,
      center: { lat: 17.007, lon: 81.77 },
      tags: { amenity: 'police', name: 'One Town Police Station' },
    },
    {
      type: 'node',
      id: 3,
      lat: 17.007,
      lon: 81.77,
      tags: { amenity: 'police', name: 'One Town Police Station' },
    },
  ],
};

describe('parseOverpassHelpPoints', () => {
  it('classifies hospitals and police stations, deduplicates, and sorts by distance', () => {
    const points = parseOverpassHelpPoints(REPLY);
    expect(points.map((p) => [p.kind, p.name])).toEqual([
      ['police', 'One Town Police Station'],
      ['firstAid', 'Aruna Hospital'],
    ]);
    expect(points[1]?.area).toBe('Main Road');
  });
});

describe('GET /api/public/help-points', () => {
  const url = new URL('https://pushkaramitra.app/api/public/help-points');

  it('fails over mirrors, caches in memory, and rejects query strings', async () => {
    expect((await handlePublicHelpPoints(new URL(`${url.href}?k=1`))).status).toBe(400);
    let calls = 0;
    const fetcher: HelpPointsFetcher = () => {
      calls += 1;
      return calls === 1
        ? Promise.resolve(new Response('busy', { status: 502 }))
        : Promise.resolve(Response.json(REPLY));
    };
    let held: Stored<readonly LiveHelpPoint[]> | null = null;
    const store: Store<readonly LiveHelpPoint[]> = {
      read: () => Promise.resolve(held),
      write: (entry) => {
        held = entry;
        return Promise.resolve();
      },
    };
    const res = await handlePublicHelpPoints(url, fetcher, store, () => NOW, [
      'https://m1.example',
      'https://m2.example',
    ]);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toContain('max-age=300');
    const cached = await handlePublicHelpPoints(
      url,
      () => Promise.resolve(new Response('down', { status: 503 })),
      store,
      () => NOW + 60_000,
      ['https://m1.example'],
    );
    expect(cached.status).toBe(200);
  });
});
