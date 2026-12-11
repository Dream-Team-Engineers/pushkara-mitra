import type { Store } from '../http/edgeCache';
import { publicError } from '../http/errors';
import { parseStrictQuery } from '../http/query';

/**
 * GET /api/public/stays: public accommodation listings around Rajamahendravaram & Kovvur ghats
 * from OpenStreetMap via Overpass API (ODbL).
 *
 * Security & privacy:
 * - Fixed bounding box around the festival ghats; zero user input and zero user position.
 * - Distances are computed against the fixed Pushkar Ghat landmark (17.0084, 81.76695).
 * - Only public map fields (name, kind, distanceKm, area, OSM map URL, website) are kept — never
 *   prices, ratings, phone numbers or live availability.
 * - Cached 12 hours in Worker memory and Cloudflare edge cache to stay polite to Overpass.
 */
export const PUBLIC_STAYS_PATH = '/api/public/stays';

export type StayKind = 'hotel' | 'guesthouse' | 'dharmashala' | 'govt';

export interface LiveStay {
  readonly id: string;
  readonly name: string;
  readonly kind: StayKind;
  readonly distanceKm: number;
  readonly lat: number;
  readonly lng: number;
  readonly area: string | null;
  readonly source: string;
  readonly mapUrl: string;
  /** The place's own website as tagged on OpenStreetMap. Crowd-sourced and not verified by us. */
  readonly website: string | null;
}

const OVERPASS_ENDPOINTS: readonly string[] = [
  'https://overpass.openstreetmap.fr/api/interpreter',
  'https://overpass-api.de/api/interpreter',
];
const USER_AGENT = 'PushkaraMitra/1.0 (https://pushkaramitra.app)';
/** Fixed Pushkar Ghat reference point (never a user position). */
const GHAT_LAT = 17.0084;
const GHAT_LON = 81.76695;
/** Bounding box covering Rajamahendravaram and Kovvur along the Godavari. */
const OVERPASS_QUERY =
  '[out:json][timeout:8];(' +
  'node["tourism"~"^(hotel|guest_house|motel)$"]["name"](16.97,81.72,17.05,81.83);' +
  'way["tourism"~"^(hotel|guest_house|motel)$"]["name"](16.97,81.72,17.05,81.83);' +
  ');out center 40;';

const CACHE_SECONDS = 12 * 60 * 60;
const OUTAGE_MS = 48 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;
const MAX_BYTES = 350_000;
const MAX_ITEMS = 25;
const MAX_NAME = 140;
const MAX_AREA = 120;
const MAX_WEBSITE = 200;

/** State tourism lodging, which the public can book. */
const GOVT_PATTERN = /\b(aptdc|haritha|tourism)\b/i;
/**
 * Lodging kept for officials (police, collector, railway, roads and similar guest or rest houses)
 * is not listed: a pilgrim sent there would likely be turned away.
 */
const OFFICIAL_BODY =
  /\b(police|collector['’]?s?|railway|r\s*&\s*b|panchay\w*|govt|government|endow?ment|officers?['’]?|irrigation|forest)\b/i;
const OFFICIAL_FACILITY = /\b(guest\s*house|rest\s*house|camp\s+house|quarters|bungalow)\b/i;
const ALWAYS_OFFICIAL = /\b(circuit\s+house|inspection\s+bungalow)\b/i;
const RESTRICTED_ACCESS = new Set(['private', 'no', 'permit']);
const DHARMASHALA_PATTERN =
  /\b(dharmashala|dharamshala|choultry|satram|chhatram|ashram|mutt|matham)\b/i;
const EXCLUDE_PATTERN =
  /\b(children\s+home|orphanage|girls\s+hostel|boys\s+hostel|ladies\s+hostel|sthree\s+sadanam)\b/i;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const clean = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';

/** Great-circle distance in km (one decimal) from the fixed Pushkar Ghat landmark. */
export function distanceFromGhatKm(lat: number, lon: number): number {
  const toRad = (deg: number): number => (deg * Math.PI) / 180;
  const dLat = toRad(lat - GHAT_LAT);
  const dLon = toRad(lon - GHAT_LON);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(GHAT_LAT)) * Math.cos(toRad(lat)) * Math.sin(dLon / 2) ** 2;
  const km = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(km * 10) / 10;
}

function classifyStay(name: string, tourism: string): StayKind {
  if (GOVT_PATTERN.test(name)) return 'govt';
  if (DHARMASHALA_PATTERN.test(name)) return 'dharmashala';
  return tourism === 'guest_house' ? 'guesthouse' : 'hotel';
}

function isOfficialOnly(name: string, access: string): boolean {
  return (
    RESTRICTED_ACCESS.has(access) ||
    ALWAYS_OFFICIAL.test(name) ||
    (OFFICIAL_BODY.test(name) && OFFICIAL_FACILITY.test(name))
  );
}

function areaFromTags(tags: Record<string, unknown>): string | null {
  const parts = [
    clean(tags['addr:street'], 60),
    clean(tags['addr:suburb'], 50),
    clean(tags['addr:city'], 40),
  ].filter((part) => part !== '');
  if (parts.length === 0) return null;
  return [...new Set(parts)].join(', ').slice(0, MAX_AREA);
}

/**
 * Anyone can edit OpenStreetMap, so a website tag is untrusted. Only a plain https address on a
 * named host is kept: no credentials, port, IP address or look-alike (punycode) name. The query and
 * fragment are dropped so no tracking or affiliate code is passed on (OQ-077).
 */
export function safeWebsite(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (text === '' || text.length > MAX_WEBSITE) return null;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username !== '' || url.password !== '') return null;
  if (url.port !== '') return null;
  const host = url.hostname;
  // A public name ends in letters; this also rejects IPv4, bracketed IPv6 and bare host names.
  if (!/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(host)) return null;
  if (host.split('.').some((label) => label.startsWith('xn--'))) return null;
  return `${url.origin}${url.pathname}`;
}

/** Parses Overpass JSON elements into deduplicated, distance-ranked public stay cards. */
export function parseOverpassStays(body: unknown): readonly LiveStay[] {
  if (!isRecord(body) || !Array.isArray(body['elements'])) return [];
  const items: LiveStay[] = [];
  const seenNames = new Set<string>();

  for (const el of body['elements']) {
    if (!isRecord(el) || !isRecord(el['tags'])) continue;
    const type = typeof el['type'] === 'string' ? el['type'] : '';
    const osmId = finite(el['id']) ? String(el['id']) : '';
    if ((type !== 'node' && type !== 'way') || osmId === '') continue;

    const tags = el['tags'];
    const name = clean(tags['name'], MAX_NAME);
    const tourism = clean(tags['tourism'], 40);
    if (name === '' || EXCLUDE_PATTERN.test(name)) continue;
    if (isOfficialOnly(name, clean(tags['access'], 20))) continue;

    const dedupeKey = name.toLowerCase();
    if (seenNames.has(dedupeKey)) continue;

    const center = isRecord(el['center']) ? el['center'] : el;
    const lat = center['lat'];
    const lon = center['lon'];
    if (!finite(lat) || !finite(lon) || lat < 16 || lat > 18 || lon < 80 || lon > 83) continue;

    seenNames.add(dedupeKey);
    const la = lat.toFixed(5);
    const lo = lon.toFixed(5);
    items.push({
      id: `osm-${type}-${osmId}`,
      name,
      kind: classifyStay(name, tourism),
      distanceKm: distanceFromGhatKm(lat, lon),
      lat: Math.round(lat * 100_000) / 100_000,
      lng: Math.round(lon * 100_000) / 100_000,
      area: areaFromTags(tags),
      source: 'OpenStreetMap (ODbL)',
      mapUrl: `https://www.openstreetmap.org/?mlat=${la}&mlon=${lo}#map=16/${la}/${lo}`,
      website: safeWebsite(tags['website']) ?? safeWebsite(tags['contact:website']),
    });
  }

  return items.sort((a, b) => a.distanceKm - b.distanceKm).slice(0, MAX_ITEMS);
}

export type StaysFetcher = (url: string, init: RequestInit) => Promise<Response>;

const BROWSER_CACHE_SECONDS = 5 * 60;

function answer(items: readonly LiveStay[], fetchedAt: number): Response {
  return Response.json(
    { kind: 'stays', fetchedAt: new Date(fetchedAt).toISOString(), items },
    { headers: { 'Cache-Control': `public, max-age=${String(BROWSER_CACHE_SECONDS)}` } },
  );
}

async function fetchFromEndpoints(
  endpoints: readonly string[],
  fetcher: StaysFetcher,
): Promise<readonly LiveStay[]> {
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
      const parsed = parseOverpassStays(JSON.parse(text));
      if (parsed.length > 0) return parsed;
    } catch {
      // Try next Overpass mirror.
    }
  }
  return [];
}

export async function handlePublicStays(
  url: URL,
  fetcher: StaysFetcher = (input, init) => fetch(input, init),
  store: Store<readonly LiveStay[]> | null = null,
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
