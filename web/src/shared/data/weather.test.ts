import { describe, expect, it } from 'vitest';
import { fetchWeather, isWeather } from './weather';

const GOOD = {
  kind: 'weather',
  updatedAt: '2026-11-28T13:00:00.000Z',
  tempC: 32,
  humidity: 61,
  windKmh: 12,
  condition: 'partly',
  rainMm: 0.2,
};

const reply =
  (status: number, body?: unknown): typeof fetch =>
  () =>
    Promise.resolve(new Response(body === undefined ? null : JSON.stringify(body), { status }));

describe('weather client', () => {
  it('accepts a good reply and rejects bad ones', () => {
    expect(isWeather(GOOD)).toBe(true);
    expect(isWeather({ ...GOOD, condition: null, rainMm: null })).toBe(true);
    expect(isWeather({ ...GOOD, tempC: 'hot' })).toBe(false);
    expect(isWeather({ ...GOOD, tempC: 99 })).toBe(false);
    expect(isWeather({ ...GOOD, humidity: 120 })).toBe(false);
    expect(isWeather({ ...GOOD, condition: 'snow' })).toBe(false);
    expect(isWeather({ ...GOOD, updatedAt: 'not a date' })).toBe(false);
    expect(isWeather(null)).toBe(false);
  });

  it('returns null on 404 (not switched on) and throws on anything else unexpected', async () => {
    expect(await fetchWeather(reply(404))).toBeNull();
    expect(await fetchWeather(reply(200, GOOD))).toMatchObject({ tempC: 32 });
    await expect(fetchWeather(reply(503))).rejects.toThrow();
    await expect(fetchWeather(reply(200, { tempC: 1 }))).rejects.toThrow();
  });
});
