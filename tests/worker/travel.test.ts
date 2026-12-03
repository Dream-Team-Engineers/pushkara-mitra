import { describe, expect, it } from 'vitest';
import type { Store, Stored } from '../../src/http/edgeCache';
import {
  handlePublicTravel,
  parseOverpassTransit,
  type TransitHub,
  type TravelFetcher,
} from '../../src/routes/travel';

const NOW = Date.parse('2026-12-03T10:00:00Z');
const REPLY = {
  elements: [
    {
      type: 'node',
      id: 1,
      lat: 16.98404,
      lon: 81.78395,
      tags: { railway: 'station', name: 'Rajahmundry', ref: 'RJY' },
    },
    {
      type: 'node',
      id: 2,
      lat: 17.007,
      lon: 81.77134,
      tags: { railway: 'station', name: 'Godavari', ref: 'GVN' },
    },
    {
      type: 'way',
      id: 3,
      center: { lat: 17.00123, lon: 81.78974 },
      tags: { amenity: 'bus_station', name: 'APSRTC Bus Station , Rajamahendravaram' },
    },
    {
      type: 'node',
      id: 4,
      lat: 17.00233,
      lon: 81.78985,
      tags: { amenity: 'bus_station', name: 'APSRTC Bus Stand Parking Area , Rajamahendravaram' },
    },
    {
      type: 'way',
      id: 5,
      center: { lat: 17.10514, lon: 81.81102 },
      tags: { aeroway: 'aerodrome', name: 'Rajahmundry Airport', iata: 'RJA' },
    },
  ],
};

describe('parseOverpassTransit', () => {
  it('classifies stations, bus stands and airport, drops parking-only nodes, and sorts by distance', () => {
    const hubs = parseOverpassTransit(REPLY);
    expect(hubs.map((h) => [h.mode, h.name, h.code])).toEqual([
      ['train', 'Godavari', 'GVN'],
      ['bus', 'APSRTC Bus Station, Rajamahendravaram', null],
      ['train', 'Rajahmundry', 'RJY'],
      ['flight', 'Rajahmundry Airport', 'RJA'],
    ]);
    expect(hubs[0]?.distanceKm).toBeLessThan(hubs[2]?.distanceKm ?? 0);
  });
});

describe('GET /api/public/travel', () => {
  const url = new URL('https://pushkaramitra.app/api/public/travel');

  it('falls over to backup mirror, caches 12h, and rejects query strings', async () => {
    expect((await handlePublicTravel(new URL(`${url.href}?mode=train`))).status).toBe(400);
    let calls = 0;
    const fetcher: TravelFetcher = () => {
      calls += 1;
      return calls === 1
        ? Promise.resolve(new Response('busy', { status: 502 }))
        : Promise.resolve(Response.json(REPLY));
    };
    let held: Stored<readonly TransitHub[]> | null = null;
    const store: Store<readonly TransitHub[]> = {
      read: () => Promise.resolve(held),
      write: (entry) => {
        held = entry;
        return Promise.resolve();
      },
    };
    const res = await handlePublicTravel(url, fetcher, store, () => NOW, [
      'https://m1.example',
      'https://m2.example',
    ]);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toContain('max-age=300');
    const cached = await handlePublicTravel(
      url,
      () => Promise.resolve(new Response('down', { status: 503 })),
      store,
      () => NOW + 60_000,
      ['https://m1.example'],
    );
    expect(cached.status).toBe(200);
  });
});
