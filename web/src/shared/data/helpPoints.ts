import { createResource } from './resource';
import { useResource } from './useResource';

/**
 * Client for GET /api/public/help-points (hospitals, clinics and police stations around the ghats
 * from OpenStreetMap via Overpass, cached by the Worker under ODbL).
 */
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

const HELP_POINTS_PATH = '/api/public/help-points';
const REQUEST_TIMEOUT_MS = 12_000;
const HOUR = 60 * 60_000;

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

export function isLiveHelpPoint(value: unknown): value is LiveHelpPoint {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r['id'] === 'string' &&
    r['id'] !== '' &&
    typeof r['name'] === 'string' &&
    r['name'] !== '' &&
    (r['kind'] === 'firstAid' || r['kind'] === 'police') &&
    finite(r['distanceKm']) &&
    r['distanceKm'] >= 0 &&
    (r['area'] === null || typeof r['area'] === 'string') &&
    finite(r['lat']) &&
    finite(r['lng']) &&
    typeof r['source'] === 'string' &&
    r['source'] !== ''
  );
}

/** Live hospitals and police stations near Pushkar Ghat, or null on 404. */
export async function fetchLiveHelpPoints(
  request: typeof fetch = (input, init) => fetch(input, init),
): Promise<readonly LiveHelpPoint[] | null> {
  const response = await request(HELP_POINTS_PATH, {
    method: 'GET',
    credentials: 'omit',
    cache: 'no-cache',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (response.status === 404) return null;
  if (response.status !== 200) throw new Error(`Help points failed: ${String(response.status)}`);
  const body: unknown = await response.json();
  const items = (body as { items?: unknown } | null)?.items;
  if (!Array.isArray(items) || !items.every(isLiveHelpPoint)) {
    throw new Error('Help points do not match their contract');
  }
  return items;
}

export const helpPointsLiveResource = createResource(fetchLiveHelpPoints, 6 * HOUR);

/** Live hospitals and police stations around the ghats, or null until ready. */
export function useLiveHelpPoints(): readonly LiveHelpPoint[] | null {
  const state = useResource(helpPointsLiveResource);
  return state.status === 'ready' ? state.data : null;
}
