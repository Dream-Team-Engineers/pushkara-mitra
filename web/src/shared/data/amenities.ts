import { createResource } from './resource';
import { useResource } from './useResource';

/**
 * Client for GET /api/public/amenities (toilets, drinking water, first aid, parking around
 * Rajamahendravaram & Kovvur ghats from OpenStreetMap ODbL). Distance and walking-minute
 * calculations run locally on-device against static ghat coordinates.
 */
export type AmenityKind = 'toilets' | 'water' | 'firstAid' | 'parking';

export interface PublicAmenity {
  readonly id: string;
  readonly kind: AmenityKind;
  readonly name: string | null;
  readonly lat: number;
  readonly lng: number;
  readonly source: string;
}

export interface NearbyAmenity {
  readonly kind: AmenityKind;
  readonly distanceM: number;
  readonly walkMin: number;
}

const AMENITIES_PATH = '/api/public/amenities';
const REQUEST_TIMEOUT_MS = 8000;
const HOUR = 60 * 60_000;
const KINDS = new Set<string>(['toilets', 'water', 'firstAid', 'parking']);

export function isPublicAmenity(value: unknown): value is PublicAmenity {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r['id'] === 'string' &&
    r['id'] !== '' &&
    typeof r['kind'] === 'string' &&
    KINDS.has(r['kind']) &&
    (r['name'] === null || typeof r['name'] === 'string') &&
    typeof r['lat'] === 'number' &&
    Number.isFinite(r['lat']) &&
    typeof r['lng'] === 'number' &&
    Number.isFinite(r['lng']) &&
    typeof r['source'] === 'string'
  );
}

export async function fetchAmenities(
  request: typeof fetch = (input, init) => fetch(input, init),
): Promise<readonly PublicAmenity[] | null> {
  const response = await request(AMENITIES_PATH, {
    method: 'GET',
    credentials: 'omit',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (response.status === 404) return null;
  if (response.status !== 200) throw new Error(`Amenities failed: ${String(response.status)}`);
  const body: unknown = await response.json();
  const items = (body as { items?: unknown } | null)?.items;
  if (!Array.isArray(items) || !items.every(isPublicAmenity)) {
    throw new Error('Amenities do not match their contract');
  }
  return items;
}

export const amenitiesResource = createResource(fetchAmenities, 12 * HOUR);

export function useLiveAmenities(): readonly PublicAmenity[] | null {
  const state = useResource(amenitiesResource);
  return state.status === 'ready' ? state.data : null;
}

function metersBetween(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return Math.round(6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

/** Finds the closest amenity of each kind within `maxMeters` of a fixed ghat coordinate. */
export function nearestAmenities(
  lat: number,
  lng: number,
  list: readonly PublicAmenity[],
  maxMeters = 1000,
): readonly NearbyAmenity[] {
  const best = new Map<AmenityKind, number>();
  for (const item of list) {
    const dist = metersBetween(lat, lng, item.lat, item.lng);
    if (dist > maxMeters) continue;
    const prev = best.get(item.kind);
    if (prev === undefined || dist < prev) best.set(item.kind, dist);
  }
  return [...best.entries()]
    .map(([kind, distanceM]) => ({
      kind,
      distanceM,
      walkMin: Math.max(1, Math.ceil(distanceM / 70)),
    }))
    .sort((a, b) => a.distanceM - b.distanceM);
}
