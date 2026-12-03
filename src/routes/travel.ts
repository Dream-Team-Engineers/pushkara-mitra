import type { Store } from '../http/edgeCache';
import { publicError } from '../http/errors';
import { parseStrictQuery } from '../http/query';
import { distanceFromGhatKm } from './stays';

/**
 * GET /api/public/travel: public transit hubs serving Rajamahendravaram & Kovvur (railway stations,
 * APSRTC / local bus stands, and Rajahmundry Airport) fetched server-side from OpenStreetMap via
 * Overpass API (ODbL).
 *
 * Security & privacy:
 * - Fixed bounding box around Rajamahendravaram / Kovvur / Rajahmundry Airport; zero user input
 *   and zero user position.
 * - Distances are computed against the fixed Pushkar Ghat landmark (17.0084, 81.76695).
 * - Cached 12 hours in Worker memory and Cloudflare edge cache.
 */
export const PUBLIC_TRAVEL_PATH = '/api/public/travel';

export type TransitMode = 'train' | 'bus' | 'flight';

export interface TransitHub {
  readonly id: string;
  readonly name: string;
  readonly mode: TransitMode;
  readonly code: string | null;
  readonly distanceKm: number;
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
  'nwr["railway"="station"]["name"](16.90,81.65,17.15,81.90);' +
  'nwr["amenity"="bus_station"]["name"](16.90,81.65,17.15,81.90);' +
  'nwr["aeroway"="aerodrome"]["name"](16.90,81.65,17.15,81.90);' +
  ');out center 35;';

const CACHE_SECONDS = 12 * 60 * 60;
const OUTAGE_MS = 48 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;
const MAX_BYTES = 350_000;
const MAX_ITEMS = 30;
const MAX_NAME = 140;
const PARKING_ONLY = /\bparking\s+area\b/i;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const clean = (value: unknown, max: number): string =>
  typeof value === 'string'
    ? value
        .replace(/\s*,\s*/g, ', ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, max)
    : '';

function modeFromTags(tags: Record<string, unknown>): TransitMode | null {
  if (tags['railway'] === 'station') return 'train';
  if (tags['amenity'] === 'bus_station') return 'bus';
  if (tags['aeroway'] === 'aerodrome') return 'flight';
  return null;
}

function codeFromTags(tags: Record<string, unknown>, mode: TransitMode): string | null {
  const raw =
    mode === 'flight'
      ? clean(tags['iata'] ?? tags['ref'], 12)
      : clean(tags['ref'] ?? tags['railway:ref'], 12);
  return raw === '' ? null : raw.toUpperCase();
}

/** Parses Overpass transit JSON elements into deduplicated, distance-ranked hub cards. */
export function parseOverpassTransit(body: unknown): readonly TransitHub[] {
  if (!isRecord(body) || !Array.isArray(body['elements'])) return [];
  const items: TransitHub[] = [];
  const seen = new Set<string>();

  for (const el of body['elements']) {
    if (!isRecord(el) || !isRecord(el['tags'])) continue;
    const type = typeof el['type'] === 'string' ? el['type'] : '';
    const osmId = finite(el['id']) ? String(el['id']) : '';
    if ((type !== 'node' && type !== 'way' && type !== 'relation') || osmId === '') continue;

    const tags = el['tags'];
    const mode = modeFromTags(tags);
    const name = clean(tags['name'], MAX_NAME);
    if (mode === null || name === '' || PARKING_ONLY.test(name)) continue;

    const key = `${mode}:${name.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
    if (seen.has(key)) continue;

    const center = isRecord(el['center']) ? el['center'] : el;
    const lat = center['lat'];
    const lon = center['lon'];
    if (!finite(lat) || !finite(lon) || lat < 16 || lat > 18 || lon < 80 || lon > 83) continue;

    seen.add(key);
    items.push({
      id: `transit-${type}-${osmId}`,
      name,
      mode,
      code: codeFromTags(tags, mode),
      distanceKm: distanceFromGhatKm(lat, lon),
      lat: Math.round(lat * 100_000) / 100_000,
      lng: Math.round(lon * 100_000) / 100_000,
      source: 'OpenStreetMap (ODbL)',
    });
  }

  return items.sort((a, b) => a.distanceKm - b.distanceKm).slice(0, MAX_ITEMS);
}

export type TravelFetcher = (url: string, init: RequestInit) => Promise<Response>;

const BROWSER_CACHE_SECONDS = 5 * 60;

function answer(items: readonly TransitHub[], fetchedAt: number): Response {
  return Response.json(
    { kind: 'travel', fetchedAt: new Date(fetchedAt).toISOString(), items },
    { headers: { 'Cache-Control': `public, max-age=${String(BROWSER_CACHE_SECONDS)}` } },
  );
}

async function fetchFromEndpoints(
  endpoints: readonly string[],
  fetcher: TravelFetcher,
): Promise<readonly TransitHub[]> {
  const body = `data=${encodeURIComponent(OVERPASS_QUERY)}`;
  for (const endpoint of endpoints) {
    try {
      const response = await fetcher(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
          'User-Agent': USER_AGENT,
        },
        body,
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!response.ok) continue;
      const text = (await response.text()).slice(0, MAX_BYTES);
      const parsed = parseOverpassTransit(JSON.parse(text));
      if (parsed.length > 0) return parsed;
    } catch {
      // Try next mirror.
    }
  }
  return [];
}

export async function handlePublicTravel(
  url: URL,
  fetcher: TravelFetcher = (input, init) => fetch(input, init),
  store: Store<readonly TransitHub[]> | null = null,
  now: () => number = Date.now,
  endpoints: readonly string[] = OVERPASS_ENDPOINTS,
): Promise<Response> {
  if (parseStrictQuery(url, []) === null) return publicError('INVALID_QUERY', 400);
  const held = (await store?.read()) ?? null;
  if (held !== null && now() < held.freshUntil) return answer(held.value, held.confirmedAt);

  const items = await fetchFromEndpoints(endpoints, fetcher);
  const time = now();
  if (items.length === 0) {
    return held !== null && time - held.confirmedAt < OUTAGE_MS
      ? answer(held.value, held.confirmedAt)
      : publicError('CONTENT_UNAVAILABLE', 404);
  }
  await store?.write({
    value: items,
    confirmedAt: time,
    freshUntil: time + CACHE_SECONDS * 1000,
    lastModified: null,
  });
  return answer(items, time);
}
