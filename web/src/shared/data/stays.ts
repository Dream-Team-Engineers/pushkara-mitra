import type { StayKind } from './fixtures';
import { createResource } from './resource';
import { useResource } from './useResource';

/**
 * Client for GET /api/public/stays (OpenStreetMap accommodations near Rajamahendravaram ghats,
 * fetched via Overpass and cached by the Worker under ODbL). Returns null on 404.
 */
export type LiveStayKind = StayKind | 'guesthouse';

export interface LiveStay {
  readonly id: string;
  readonly name: string;
  readonly kind: LiveStayKind;
  readonly distanceKm: number;
  readonly lat: number;
  readonly lng: number;
  readonly area: string | null;
  readonly source: string;
  readonly mapUrl: string;
  /** Unverified website tag from OpenStreetMap. Absent in copies saved before it was added. */
  readonly website?: string | null;
}

const STAYS_PATH = '/api/public/stays';
const REQUEST_TIMEOUT_MS = 12_000;
const HOUR = 60 * 60_000;

function isHttps(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

export function isLiveStay(value: unknown): value is LiveStay {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r['id'] === 'string' &&
    r['id'] !== '' &&
    typeof r['name'] === 'string' &&
    r['name'] !== '' &&
    (r['kind'] === 'hotel' ||
      r['kind'] === 'guesthouse' ||
      r['kind'] === 'dharmashala' ||
      r['kind'] === 'govt') &&
    typeof r['distanceKm'] === 'number' &&
    Number.isFinite(r['distanceKm']) &&
    r['distanceKm'] >= 0 &&
    typeof r['lat'] === 'number' &&
    Number.isFinite(r['lat']) &&
    typeof r['lng'] === 'number' &&
    Number.isFinite(r['lng']) &&
    (r['area'] === null || typeof r['area'] === 'string') &&
    typeof r['source'] === 'string' &&
    r['source'] !== '' &&
    typeof r['mapUrl'] === 'string' &&
    isHttps(r['mapUrl']) &&
    (r['website'] === undefined ||
      r['website'] === null ||
      (typeof r['website'] === 'string' && isHttps(r['website'])))
  );
}

/** Nearby OpenStreetMap stays, or null when unavailable (404). */
export async function fetchLiveStays(
  request: typeof fetch = (input, init) => fetch(input, init),
): Promise<readonly LiveStay[] | null> {
  const response = await request(STAYS_PATH, {
    method: 'GET',
    credentials: 'omit',
    cache: 'no-cache',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (response.status === 404) return null;
  if (response.status !== 200) throw new Error(`Stays failed: ${String(response.status)}`);
  const body: unknown = await response.json();
  const items = (body as { items?: unknown } | null)?.items;
  if (!Array.isArray(items) || !items.every(isLiveStay)) {
    throw new Error('Stays do not match their contract');
  }
  return items;
}

export const staysLiveResource = createResource(fetchLiveStays, 6 * HOUR);

/** Live OpenStreetMap stays near Pushkar Ghat, or null until ready. */
export function useLiveStays(): readonly LiveStay[] | null {
  const state = useResource(staysLiveResource);
  return state.status === 'ready' ? state.data : null;
}
