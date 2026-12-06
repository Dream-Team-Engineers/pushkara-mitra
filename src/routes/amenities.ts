import type { Store } from '../http/edgeCache';
import { publicError } from '../http/errors';
import { parseStrictQuery } from '../http/query';

/**
 * GET /api/public/amenities: public pilgrim amenities around Rajamahendravaram & Kovvur ghats
 * (toilets, drinking water, parking, medical clinics/pharmacies) from OpenStreetMap Overpass (ODbL).
 *
 * Security & privacy:
 * - Fixed bounding box around Rajamahendravaram & Kovvur ghats; zero user input or position.
 * - Cached 12 hours in Worker memory and Cloudflare edge cache.
 */
export const PUBLIC_AMENITIES_PATH = '/api/public/amenities';

export type AmenityKind = 'toilets' | 'water' | 'firstAid' | 'parking';

export interface PublicAmenity {
  readonly id: string;
  readonly kind: AmenityKind;
  readonly name: string | null;
  readonly lat: number;
  readonly lng: number;
  readonly source: string;
}

const OVERPASS_ENDPOINTS: readonly string[] = [
  'https://overpass.openstreetmap.fr/api/interpreter',
  'https://overpass-api.de/api/interpreter',
];
const USER_AGENT = 'PushkaraMitra/1.0 (https://pushkaramitra.app)';
const OVERPASS_QUERY =
  '[out:json][timeout:8];(' +
  'nwr["amenity"~"^(toilets|drinking_water|parking|hospital|clinic|pharmacy)$"](16.96,81.71,17.05,81.83);' +
  ');out center 80;';

const CACHE_SECONDS = 12 * 60 * 60;
const BROWSER_CACHE_SECONDS = 15 * 60;
const OUTAGE_MS = 48 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;
const MAX_BYTES = 400_000;
const MAX_ITEMS = 80;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const clean = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';

function kindFor(amenity: string): AmenityKind | null {
  if (amenity === 'toilets') return 'toilets';
  if (amenity === 'drinking_water') return 'water';
  if (amenity === 'parking') return 'parking';
  if (amenity === 'hospital' || amenity === 'clinic' || amenity === 'pharmacy') return 'firstAid';
  return null;
}

export function parseOverpassAmenities(body: unknown): readonly PublicAmenity[] {
  if (!isRecord(body) || !Array.isArray(body['elements'])) return [];
  const items: PublicAmenity[] = [];
  const seen = new Set<string>();
  for (const el of body['elements']) {
    if (!isRecord(el) || !isRecord(el['tags'])) continue;
    const type = typeof el['type'] === 'string' ? el['type'] : '';
    const osmId = finite(el['id']) ? String(el['id']) : '';
    if ((type !== 'node' && type !== 'way' && type !== 'relation') || osmId === '') continue;
    const tags = el['tags'];
    const kind = kindFor(clean(tags['amenity'], 30));
    if (kind === null) continue;
    const center = isRecord(el['center']) ? el['center'] : el;
    const lat = center['lat'];
    const lon = center['lon'];
    if (!finite(lat) || !finite(lon) || lat < 16 || lat > 18 || lon < 80 || lon > 83) continue;
    const key = `${type}-${osmId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const rawName = clean(tags['name'], 100);
    items.push({
      id: `amen-${key}`,
      kind,
      name: rawName === '' ? null : rawName,
      lat: Math.round(lat * 100_000) / 100_000,
      lng: Math.round(lon * 100_000) / 100_000,
      source: 'OpenStreetMap (ODbL)',
    });
    if (items.length >= MAX_ITEMS) break;
  }
  return items;
}

export type AmenitiesFetcher = (url: string, init: RequestInit) => Promise<Response>;

function answer(items: readonly PublicAmenity[], fetchedAt: number): Response {
  return Response.json(
    { kind: 'amenities', fetchedAt: new Date(fetchedAt).toISOString(), items },
    { headers: { 'Cache-Control': `public, max-age=${String(BROWSER_CACHE_SECONDS)}` } },
  );
}

export async function handlePublicAmenities(
  url: URL,
  fetcher: AmenitiesFetcher = (input, init) => fetch(input, init),
  store: Store<readonly PublicAmenity[]> | null = null,
  now: () => number = Date.now,
): Promise<Response> {
  if (parseStrictQuery(url, []) === null) return publicError('INVALID_QUERY', 400);

  const held = (await store?.read()) ?? null;
  if (held !== null && now() < held.freshUntil) return answer(held.value, held.confirmedAt);

  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const upstream = await fetcher(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
          'User-Agent': USER_AGENT,
        },
        body: `data=${encodeURIComponent(OVERPASS_QUERY)}`,
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!upstream.ok) continue;
      const body: unknown = JSON.parse((await upstream.text()).slice(0, MAX_BYTES));
      const items = parseOverpassAmenities(body);
      if (items.length === 0) continue;
      const time = now();
      await store?.write({
        value: items,
        confirmedAt: time,
        freshUntil: time + CACHE_SECONDS * 1000,
        lastModified: null,
      });
      return answer(items, time);
    } catch {
      // Try next Overpass mirror.
    }
  }

  const time = now();
  return held !== null && time - held.confirmedAt < OUTAGE_MS
    ? answer(held.value, held.confirmedAt)
    : publicError('CONTENT_UNAVAILABLE', 404);
}
