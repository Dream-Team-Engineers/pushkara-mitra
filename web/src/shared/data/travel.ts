import type { TravelMode } from './fixtures';
import { createResource } from './resource';
import { useResource } from './useResource';

/**
 * Client for GET /api/public/travel (real railway stations, APSRTC/local bus stands and
 * Rajahmundry Airport around the festival ghats, fetched via Overpass and cached by the Worker).
 */
export interface TransitHub {
  readonly id: string;
  readonly name: string;
  readonly mode: TravelMode;
  readonly code: string | null;
  readonly distanceKm: number;
  readonly lat: number;
  readonly lng: number;
  readonly source: string;
}

const TRAVEL_PATH = '/api/public/travel';
const REQUEST_TIMEOUT_MS = 12_000;
const HOUR = 60 * 60_000;

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

export function isTransitHub(value: unknown): value is TransitHub {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r['id'] === 'string' &&
    r['id'] !== '' &&
    typeof r['name'] === 'string' &&
    r['name'] !== '' &&
    (r['mode'] === 'train' || r['mode'] === 'bus' || r['mode'] === 'flight') &&
    (r['code'] === null || typeof r['code'] === 'string') &&
    finite(r['distanceKm']) &&
    r['distanceKm'] >= 0 &&
    finite(r['lat']) &&
    finite(r['lng']) &&
    typeof r['source'] === 'string' &&
    r['source'] !== ''
  );
}

/** Live transit hubs near Pushkar Ghat, or null when unavailable (404). */
export async function fetchLiveTravel(
  request: typeof fetch = (input, init) => fetch(input, init),
): Promise<readonly TransitHub[] | null> {
  const response = await request(TRAVEL_PATH, {
    method: 'GET',
    credentials: 'omit',
    cache: 'no-cache',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (response.status === 404) return null;
  if (response.status !== 200) throw new Error(`Travel failed: ${String(response.status)}`);
  const body: unknown = await response.json();
  const items = (body as { items?: unknown } | null)?.items;
  if (!Array.isArray(items) || !items.every(isTransitHub)) {
    throw new Error('Travel hubs do not match their contract');
  }
  return items;
}

export const travelLiveResource = createResource(fetchLiveTravel, 6 * HOUR);

/** Live transit hubs around Rajamahendravaram, or null until ready. */
export function useLiveTravel(): readonly TransitHub[] | null {
  const state = useResource(travelLiveResource);
  return state.status === 'ready' ? state.data : null;
}
