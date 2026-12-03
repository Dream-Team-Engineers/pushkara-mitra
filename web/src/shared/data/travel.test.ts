import { describe, expect, it } from 'vitest';
import { fetchLiveTravel, isTransitHub } from './travel';

const HUB = {
  id: 'transit-node-1',
  name: 'Rajahmundry',
  mode: 'train',
  code: 'RJY',
  distanceKm: 3.2,
  lat: 16.98404,
  lng: 81.78396,
  source: 'OpenStreetMap (ODbL)',
};

const reply =
  (status: number, body: unknown): typeof fetch =>
  () =>
    Promise.resolve(Response.json(body, { status }));

describe('live travel client', () => {
  it('validates transit hub records strictly', () => {
    expect(isTransitHub(HUB)).toBe(true);
    expect(isTransitHub({ ...HUB, code: null })).toBe(true);
    expect(isTransitHub({ ...HUB, mode: 'ferry' })).toBe(false);
    expect(isTransitHub({ ...HUB, distanceKm: -1 })).toBe(false);
    expect(isTransitHub(null)).toBe(false);
  });

  it('returns hubs, null on 404, and throws on invalid responses', async () => {
    expect(await fetchLiveTravel(reply(200, { items: [HUB] }))).toEqual([HUB]);
    expect(await fetchLiveTravel(reply(404, {}))).toBeNull();
    await expect(fetchLiveTravel(reply(200, { items: [{ ...HUB, name: '' }] }))).rejects.toThrow();
    await expect(fetchLiveTravel(reply(502, {}))).rejects.toThrow();
  });
});
