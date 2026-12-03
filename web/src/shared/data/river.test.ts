import { describe, expect, it } from 'vitest';
import { fetchRiver, isLiveRiver } from './river';

const READING = {
  id: 'rajahmundry',
  name: 'Rajahmundry (Godavari)',
  levelM: 14.1,
  warningM: 17.5,
  dangerM: 19.5,
  trend: 'rising',
  observedAt: '2026-12-03T03:00:00.000Z',
  status: 'low',
};

const reply =
  (status: number, body: unknown): typeof fetch =>
  () =>
    Promise.resolve(Response.json(body, { status }));

describe('river client', () => {
  it('validates readings strictly', () => {
    expect(isLiveRiver(READING)).toBe(true);
    expect(isLiveRiver({ ...READING, trend: null })).toBe(true);
    expect(isLiveRiver({ ...READING, id: 'elsewhere' })).toBe(false);
    expect(isLiveRiver({ ...READING, levelM: '14' })).toBe(false);
    expect(isLiveRiver({ ...READING, dangerM: 10 })).toBe(false);
    expect(isLiveRiver({ ...READING, status: 'flood' })).toBe(false);
    expect(isLiveRiver({ ...READING, observedAt: 'soon' })).toBe(false);
    expect(isLiveRiver(null)).toBe(false);
  });

  it('returns readings, null on 404, and throws on anything else', async () => {
    expect(await fetchRiver(reply(200, { items: [READING] }))).toEqual([READING]);
    expect(await fetchRiver(reply(404, {}))).toBeNull();
    await expect(
      fetchRiver(reply(200, { items: [{ ...READING, status: 'x' }] })),
    ).rejects.toThrow();
    await expect(fetchRiver(reply(200, {}))).rejects.toThrow();
    await expect(fetchRiver(reply(503, {}))).rejects.toThrow();
  });
});
