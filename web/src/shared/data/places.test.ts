import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { loadPlaces, parsePlaces, resetPlacesCache } from './places';

const good = { id: 'node/1', category: 'ghat', name: 'Pushkar Ghat', lat: 17, lng: 81.78 };

describe('parsePlaces', () => {
  it('keeps valid places and optional Telugu and Hindi names', () => {
    const [place] = parsePlaces({ places: [{ ...good, nameTe: 'పుష్కర ఘాట్', nameHi: 'पुष्कर घाट' }] });
    expect(place).toMatchObject({ name: 'Pushkar Ghat', nameTe: 'పుష్కర ఘాట్', nameHi: 'पुष्कर घाट' });
  });

  it('drops rows that are malformed, unknown, off the globe or oversized', () => {
    const rows = [
      good,
      { ...good, id: 'node/2', category: 'casino' },
      { ...good, id: 'node/3', lat: 'x' },
      { ...good, id: 'node/4', lat: 91 },
      { ...good, id: 'node/5', name: '' },
      { ...good, id: 'node/6', name: 'x'.repeat(500) },
      null,
      'text',
    ];
    expect(parsePlaces({ places: rows }).map((place) => place.id)).toEqual(['node/1']);
  });

  it('keeps a travel place with its kind and drops one without a known kind', () => {
    const station = { ...good, id: 'node/7', category: 'transport', name: 'Godavari' };
    const rows = [
      { ...station, mode: 'rail' },
      { ...station, id: 'node/8', mode: 'boat' },
      { ...station, id: 'node/9' },
      { ...good, id: 'node/10', mode: 'rail' },
    ];
    const parsed = parsePlaces({ places: rows });
    expect(parsed.map((place) => place.id)).toEqual(['node/7', 'node/10']);
    expect(parsed[0]).toMatchObject({ category: 'transport', mode: 'rail' });
    // A kind is only kept on travel places.
    expect(parsed[1]).not.toHaveProperty('mode');
  });

  it('ships railway stations, the airport and bus stands inside the map area', () => {
    const file = JSON.parse(
      readFileSync(resolve(process.cwd(), 'web/public/maps/places.json'), 'utf8'),
    ) as {
      readonly verified: boolean;
      readonly places: readonly unknown[];
    };
    expect(file.verified).toBe(false);
    const transport = parsePlaces(file).filter((place) => place.category === 'transport');
    expect(transport.length).toBe(
      file.places.filter((row) => (row as { category?: unknown }).category === 'transport').length,
    );
    const names = (mode: string) =>
      transport.filter((place) => place.mode === mode).map((place) => place.name);
    expect(names('rail')).toEqual(expect.arrayContaining(['Rajahmundry', 'Godavari', 'Kovvur']));
    expect(names('air')).toEqual(['Rajahmundry Airport Terminal']);
    expect(names('bus')).toEqual(expect.arrayContaining(['APSRTC Bus Station, Rajamahendravaram']));
    for (const place of transport) {
      expect(place.id).toMatch(/^(node|way|relation)\/\d+$/);
      expect(place.lng).toBeGreaterThanOrEqual(81.6);
      expect(place.lng).toBeLessThanOrEqual(81.95);
      expect(place.lat).toBeGreaterThanOrEqual(16.88);
      expect(place.lat).toBeLessThanOrEqual(17.28);
    }
  });

  it('returns nothing for a body that is not a place list', () => {
    expect(parsePlaces(null)).toEqual([]);
    expect(parsePlaces({ places: 'no' })).toEqual([]);
    expect(parsePlaces([])).toEqual([]);
  });
});

describe('loadPlaces', () => {
  beforeEach(() => {
    resetPlacesCache();
  });

  const reply = (body: string, type: string, status = 200) =>
    (() =>
      Promise.resolve(
        new Response(body, { status, headers: { 'Content-Type': type } }),
      )) as unknown as typeof fetch;

  it('loads the list and remembers it', async () => {
    let calls = 0;
    const request = (() => {
      calls += 1;
      return Promise.resolve(Response.json({ places: [good] }));
    }) as unknown as typeof fetch;
    expect(await loadPlaces(request)).toHaveLength(1);
    expect(await loadPlaces(request)).toHaveLength(1);
    expect(calls).toBe(1);
  });

  it('treats an HTML fallback page or an error as no places, and retries next time', async () => {
    expect(await loadPlaces(reply('<html></html>', 'text/html'))).toEqual([]);
    expect(await loadPlaces(reply('{}', 'application/json', 404))).toEqual([]);
    expect(
      await loadPlaces(reply(JSON.stringify({ places: [good] }), 'application/json')),
    ).toHaveLength(1);
  });

  it('treats a network failure as no places', async () => {
    const down = (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch;
    expect(await loadPlaces(down)).toEqual([]);
  });
});
