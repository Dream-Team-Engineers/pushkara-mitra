import { useEffect } from 'preact/hooks';
import { createResource } from './resource';
import { useResource } from './useResource';

/**
 * Client for GET /api/public/alerts (recent Andhra Pradesh SDMA warnings via NDMA SACHET,
 * fetched and cached by the Worker). The reply is validated item by item; anything off throws
 * so the screen keeps its last good data. A 404 means FLAG_ALERTS is off or unavailable: callers
 * show nothing. Links only ever point to https pages.
 */
export type AlertSeverity = 'extreme' | 'severe' | 'moderate' | 'minor';

export interface AlertItem {
  readonly id: string;
  readonly title: string;
  readonly source: string;
  readonly url: string;
  /** ISO 8601 UTC. */
  readonly issuedAt: string;
  readonly severity?: AlertSeverity;
  readonly area?: string;
  readonly description?: string;
  readonly instruction?: string;
  readonly expiresAt?: string;
}

const ALERTS_PATH = '/api/public/alerts';
const REQUEST_TIMEOUT_MS = 8000;
const MINUTE = 60_000;

function isHttps(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

export function isAlertItem(value: unknown): value is AlertItem {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r['id'] === 'string' &&
    r['id'] !== '' &&
    typeof r['title'] === 'string' &&
    r['title'] !== '' &&
    typeof r['source'] === 'string' &&
    r['source'] !== '' &&
    typeof r['url'] === 'string' &&
    isHttps(r['url']) &&
    typeof r['issuedAt'] === 'string' &&
    !Number.isNaN(Date.parse(r['issuedAt']))
  );
}

/** Recent alerts, or null when the feed is off or unavailable (404). */
export async function fetchAlerts(
  request: typeof fetch = (input, init) => fetch(input, init),
): Promise<readonly AlertItem[] | null> {
  const response = await request(ALERTS_PATH, {
    method: 'GET',
    credentials: 'omit',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (response.status === 404) return null;
  if (response.status !== 200) throw new Error(`Alerts failed: ${String(response.status)}`);
  const body: unknown = await response.json();
  const items = (body as { items?: unknown } | null)?.items;
  if (!Array.isArray(items) || !items.every(isAlertItem)) {
    throw new Error('Alerts do not match their contract');
  }
  return items;
}

export const alertsResource = createResource(fetchAlerts, 5 * MINUTE);

/** Live alerts for Home and Conditions, re-checked every 5 minutes while visible. Null until ready. */
export function useLiveAlerts(): readonly AlertItem[] | null {
  const state = useResource(alertsResource);
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void alertsResource.refresh();
    }, 5 * MINUTE);
    return () => {
      clearInterval(timer);
    };
  }, []);
  return state.status === 'ready' ? state.data : null;
}
