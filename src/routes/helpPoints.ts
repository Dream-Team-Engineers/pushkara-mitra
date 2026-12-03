import type { Store } from '../http/edgeCache';
import { publicError } from '../http/errors';
import { parseStrictQuery } from '../http/query';
import { distanceFromGhatKm } from './stays';

/**
 * GET /api/public/help-points: public hospitals, emergency clinics and police stations around
 * Rajamahendravaram & Kovvur ghats from OpenStreetMap via Overpass API (ODbL).
 *
 * Security & privacy:
 * - Fixed bounding box around the festival ghats; zero user input and zero user position.
 * - Distances are computed against the fixed Pushkar Ghat landmark (17.0084, 81.76695).
 * - Cached 12 hours in Worker memory; short 5-minute browser cache.
 */
export const PUBLIC_HELP_POINTS_PATH = '/api/public/help-points';

export type LiveHelpKind = 'firstAid' | 'police';

export interface LiveHelpPoint {
  readonly id: string;
  readonly name: string;
  readonly kind: LiveHelpKind;
  readonly distanceKm: number;
  readonly area: string | null;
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
  'nwr["amenity"="police"]["name"](16.96,81.71,17.06,81.84);' +
  'nwr["amenity"~"^(hospital|clinic)$"]["name"](16.97,81.72,17.05,81.83);' +
  ');out center 40;';

const CACHE_SECONDS = 12 * 60 * 60;
const BROWSER_CACHE_SECONDS = 5 * 60;
const OUTAGE_MS = 48 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;
const MAX_BYTES = 350_000;
const MAX_ITEMS = 20;
const MAX_NAME = 140;
const MAX_AREA = 120;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const clean = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';

function areaFromTags(tags: Record<string, unknown>): string | null {
  const parts = [
    clean(tags['addr:street'], 60),
    clean(tags['addr:suburb'], 50),
    clean(tags['addr:city'], 40),
  ].filter((part) => part !== '');
  return parts.length === 0 ? null : [...new Set(parts)].join(', ').slice(0, MAX_AREA);
}

/** Parses Overpass hospital, clinic and police elements sorted nearest to Pushkar Ghat. */
export function parseOverpassHelpPoints(body: unknown): readonly LiveHelpPoint[] {
  if (!isRecord(body) || !Array.isArray(body['elements'])) return [];
  const items: LiveHelpPoint[] = [];
  const seen = new Set<string>();

  for (const el of body['elements']) {
    if (!isRecord(el) || !isRecord(el['tags'])) continue;
    const type = typeof el['type'] === 'string' ? el['type'] : '';
    const osmId = finite(el['id']) ? String(el['id']) : '';
    if ((type !== 'node' && type !== 'way' && type !== 'relation') || osmId === '') continue;

    const tags = el['tags'];
    const amenity = clean(tags['amenity'], 30);
    const kind: LiveHelpKind | null =
      amenity === 'police'
        ? 'police'
        : amenity === 'hospital' || amenity === 'clinic'
          ? 'firstAid'
          : null;
    const name = clean(tags['name'], MAX_NAME);
    if (kind === null || name === '') continue;

    const dedupe = `${kind}:${name.toLowerCase()}`;
    if (seen.has(dedupe)) continue;

    const center = isRecord(el['center']) ? el['center'] : el;
    const lat = center['lat'];
    const lon = center['lon'];
    if (!finite(lat) || !finite(lon) || lat < 16 || lat > 18 || lon < 80 || lon > 83) continue;

    seen.add(dedupe);
    items.push({
      id: `help-${type}-${osmId}`,
      name,
      kind,
      distanceKm: distanceFromGhatKm(lat, lon),
      area: areaFromTags(tags),
      lat: Math.round(lat * 100_000) / 100_000,
      lng: Math.round(lon * 100_000) / 100_000,
      source: 'OpenStreetMap (ODbL)',
    });
  }

  return items.sort((a, b) => a.distanceKm - b.distanceKm).slice(0, MAX_ITEMS);
}

export type HelpPointsFetcher = (url: string, init: RequestInit) => Promise<Response>;

function answer(items: readonly LiveHelpPoint[], fetchedAt: number): Response {
  return Response.json(
    { kind: 'help-points', fetchedAt: new Date(fetchedAt).toISOString(), items },
    { headers: { 'Cache-Control': `public, max-age=${String(BROWSER_CACHE_SECONDS)}` } },
  );
}

async function fetchFromEndpoints(
  endpoints: readonly string[],
  fetcher: HelpPointsFetcher,
): Promise<readonly LiveHelpPoint[]> {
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
      const parsed = parseOverpassHelpPoints(JSON.parse(text));
      if (parsed.length > 0) return parsed;
    } catch {
      // Try next mirror.
    }
  }
  return [];
}

export async function handlePublicHelpPoints(
  url: URL,
  fetcher: HelpPointsFetcher = (input, init) => fetch(input, init),
  store: Store<readonly LiveHelpPoint[]> | null = null,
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
