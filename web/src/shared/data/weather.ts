import { useEffect } from 'preact/hooks';
import { createResource } from './resource';
import { useResource } from './useResource';

/**
 * Client for GET /api/public/weather (the current weather for Rajamahendravaram, from MET Norway,
 * fetched and cached by the Worker). The reply is checked field by field; anything off throws so the
 * strip keeps its last good data. A 404 means the service is not switched on: callers show "unavailable".
 */
export type WeatherCondition = 'clear' | 'partly' | 'cloudy' | 'rain' | 'thunder' | 'fog';
const CONDITIONS: readonly string[] = ['clear', 'partly', 'cloudy', 'rain', 'thunder', 'fog'];

export interface Weather {
  readonly updatedAt: string;
  readonly tempC: number;
  readonly feelsLikeC?: number;
  readonly humidity: number;
  readonly windKmh: number;
  readonly condition: WeatherCondition | null;
  readonly rainMm: number | null;
}

const WEATHER_PATH = '/api/public/weather';
/** MET Norway's credit page (linked from its FAQ), shown with the weather as CC BY 4.0 requires (OQ-049). */
export const WEATHER_CREDIT_URL =
  'https://www.met.no/en/free-meteorological-data/Licensing-and-crediting';
const REQUEST_TIMEOUT_MS = 8000;
const MINUTE = 60_000;

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

export function isWeather(value: unknown): value is Weather {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r['updatedAt'] === 'string' &&
    !Number.isNaN(Date.parse(r['updatedAt'])) &&
    isNumber(r['tempC']) &&
    r['tempC'] >= -50 &&
    r['tempC'] <= 60 &&
    (r['feelsLikeC'] === undefined ||
      (isNumber(r['feelsLikeC']) && r['feelsLikeC'] >= -50 && r['feelsLikeC'] <= 70)) &&
    isNumber(r['humidity']) &&
    r['humidity'] >= 0 &&
    r['humidity'] <= 100 &&
    isNumber(r['windKmh']) &&
    r['windKmh'] >= 0 &&
    (r['condition'] === null ||
      (typeof r['condition'] === 'string' && CONDITIONS.includes(r['condition']))) &&
    (r['rainMm'] === null || (isNumber(r['rainMm']) && r['rainMm'] >= 0))
  );
}

/** The current weather, or null when the service is not switched on (404). */
export async function fetchWeather(
  request: typeof fetch = (input, init) => fetch(input, init),
): Promise<Weather | null> {
  const response = await request(WEATHER_PATH, {
    method: 'GET',
    credentials: 'omit',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (response.status === 404) return null;
  if (response.status !== 200) throw new Error(`Weather failed: ${String(response.status)}`);
  const body: unknown = await response.json();
  if (!isWeather(body)) throw new Error('Weather does not match its contract');
  return body;
}

export const weatherResource = createResource(fetchWeather, 30 * MINUTE);

/** The current weather for the Home strip, re-checked every 30 minutes while the page is visible. */
export function useLiveWeather(): Weather | null {
  const state = useResource(weatherResource);
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void weatherResource.refresh();
    }, 30 * MINUTE);
    return () => {
      clearInterval(timer);
    };
  }, []);
  return state.status === 'ready' ? state.data : null;
}
