import { describe, expect, it } from 'vitest';
import { fetchLiveHelpPoints, isLiveHelpPoint } from './helpPoints';

const POINT = {
  id: 'help-node-1',
  name: 'Aruna Hospital',
  kind: 'firstAid',
  distanceKm: 1.9,
  area: 'Main Road',
  lat: 16.9937,
  lng: 81.7765,
  source: 'OpenStreetMap (ODbL)',
};

const reply =
  (status: number, body: unknown): typeof fetch =>
  () =>
    Promise.resolve(Response.json(body, { status }));

describe('live help-points client', () => {
  it('validates medical and police points strictly', () => {
    expect(isLiveHelpPoint(POINT)).toBe(true);
    expect(isLiveHelpPoint({ ...POINT, kind: 'police', area: null })).toBe(true);
    expect(isLiveHelpPoint({ ...POINT, kind: 'lost' })).toBe(false);
    expect(isLiveHelpPoint({ ...POINT, distanceKm: -1 })).toBe(false);
    expect(isLiveHelpPoint(null)).toBe(false);
  });

  it('returns points, null on 404, and throws on invalid responses', async () => {
    expect(await fetchLiveHelpPoints(reply(200, { items: [POINT] }))).toEqual([POINT]);
    expect(await fetchLiveHelpPoints(reply(404, {}))).toBeNull();
    await expect(
      fetchLiveHelpPoints(reply(200, { items: [{ ...POINT, name: '' }] })),
    ).rejects.toThrow();
    await expect(fetchLiveHelpPoints(reply(502, {}))).rejects.toThrow();
  });
});
