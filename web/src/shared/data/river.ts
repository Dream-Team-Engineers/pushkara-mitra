import { useEffect } from 'preact/hooks';
import { createResource } from './resource';
import { useResource } from './useResource';

/**
 * Client for GET /api/public/river (the latest official gauge readings for the Godavari at
 * Rajahmundry and Dowleswaram, read by the Worker from an owner-set feed and cached). The reply is
 * validated reading by reading; anything off throws so the tile keeps its last good data. A 404 means
 * the service is not switched on or has no fresh reading: callers fall back to "No data".
 */
export type RiverStatus = 'low' | 'moderate' | 'high';
export type RiverTrend = 'rising' | 'steady' | 'falling';

export interface LiveRiver {
  readonly id: 'rajahmundry' | 'dowleswaram';
  readonly name: string;
  readonly levelM: number;
  readonly warningM: number;
  readonly dangerM: number;
  readonly trend: RiverTrend | null;
  /** ISO 8601 UTC. */
  readonly observedAt: string;
  readonly status: RiverStatus;
}

const RIVER_PATH = '/api/public/river';
const REQUEST_TIMEOUT_MS = 8000;
const MINUTE = 60_000;

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

export function isLiveRiver(value: unknown): value is LiveRiver {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    (r['id'] === 'rajahmundry' || r['id'] === 'dowleswaram') &&
    typeof r['name'] === 'string' &&
    r['name'] !== '' &&
    isNumber(r['levelM']) &&
    isNumber(r['warningM']) &&
    isNumber(r['dangerM']) &&
    r['dangerM'] >= r['warningM'] &&
    (r['trend'] === null ||
      r['trend'] === 'rising' ||
      r['trend'] === 'steady' ||
      r['trend'] === 'falling') &&
    typeof r['observedAt'] === 'string' &&
    !Number.isNaN(Date.parse(r['observedAt'])) &&
    (r['status'] === 'low' || r['status'] === 'moderate' || r['status'] === 'high')
  );
}

/** Official gauge readings, or null when the service is off or has nothing fresh (404). */
export async function fetchRiver(
  request: typeof fetch = (input, init) => fetch(input, init),
): Promise<readonly LiveRiver[] | null> {
  const response = await request(RIVER_PATH, {
    method: 'GET',
    credentials: 'omit',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (response.status === 404) return null;
  if (response.status !== 200) throw new Error(`River failed: ${String(response.status)}`);
  const body: unknown = await response.json();
  const items = (body as { items?: unknown } | null)?.items;
  if (!Array.isArray(items) || !items.every(isLiveRiver)) {
    throw new Error('River does not match its contract');
  }
  return items;
}

export const riverResource = createResource(fetchRiver, 30 * MINUTE);

/** Official gauge readings for the Conditions river tile, re-checked every 15 minutes while visible. */
export function useLiveRiver(): readonly LiveRiver[] | null {
  const state = useResource(riverResource);
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void riverResource.refresh();
    }, 15 * MINUTE);
    return () => {
      clearInterval(timer);
    };
  }, []);
  return state.status === 'ready' && state.data !== null && state.data.length > 0
    ? state.data
    : null;
}
