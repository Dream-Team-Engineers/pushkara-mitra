import { describe, expect, it } from 'vitest';
import { fetchLiveStays, isLiveStay } from './stays';

const STAY = {
  id: 'osm-node-1',
  name: 'River Bay Resort',
  kind: 'hotel',
  distanceKm: 0.4,
  lat: 17.01,
  lng: 81.77,
  area: 'Beach Road',
  source: 'OpenStreetMap (ODbL)',
  mapUrl: 'https://www.openstreetmap.org/?mlat=17.01000&mlon=81.77000#map=16/17.01000/81.77000',
};

const reply =
  (status: number, body: unknown): typeof fetch =>
  () =>
    Promise.resolve(Response.json(body, { status }));

describe('live stays client', () => {
  it('validates OpenStreetMap stay records strictly', () => {
    expect(isLiveStay(STAY)).toBe(true);
    expect(isLiveStay({ ...STAY, area: null })).toBe(true);
    expect(isLiveStay({ ...STAY, kind: 'guesthouse' })).toBe(true);
    expect(isLiveStay({ ...STAY, distanceKm: -1 })).toBe(false);
    expect(isLiveStay({ ...STAY, kind: 'resort' })).toBe(false);
    expect(isLiveStay({ ...STAY, mapUrl: 'http://openstreetmap.org' })).toBe(false);
    expect(isLiveStay({ ...STAY, website: null })).toBe(true);
    expect(isLiveStay({ ...STAY, website: 'https://hotel.example.in/' })).toBe(true);
    expect(isLiveStay({ ...STAY, website: 'javascript:alert(1)' })).toBe(false);
    expect(isLiveStay(null)).toBe(false);
  });

  it('returns stays, null on 404, and throws on invalid responses', async () => {
    expect(await fetchLiveStays(reply(200, { items: [STAY] }))).toEqual([STAY]);
    expect(await fetchLiveStays(reply(404, {}))).toBeNull();
    await expect(
      fetchLiveStays(reply(200, { items: [{ ...STAY, mapUrl: 'javascript:alert(1)' }] })),
    ).rejects.toThrow();
    await expect(fetchLiveStays(reply(502, {}))).rejects.toThrow();
  });
});
