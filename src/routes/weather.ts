import type { Store } from '../http/edgeCache';
import { publicError } from '../http/errors';
import { parseStrictQuery } from '../http/query';
import { envFlags } from '../flags';

/**
 * GET /api/public/weather: the current weather for Rajamahendravaram, for the Home weather strip.
 *
 * Source: MET Norway Locationforecast 2.0 (api.met.no), data under CC BY 4.0, free including commercial
 * use. Its terms of service must be read and accepted by a human in authority before use, so this route
 * answers 404 (the strip then says "unavailable") until the owner has accepted them and set both
 * FLAG_WEATHER=enabled and WEATHER_USER_AGENT (OQ-049). Other rules from those terms, as read on
 * 2026-11-28: send an identifying User-Agent with a domain and a contact; truncate coordinates to 4
 * decimals; cache and serve end users through our own server (done here); outside the Nordic area the
 * forecast changes every 6 hours, so wait at least 3 hours before asking again (the edge cache keeps it
 * at least that long, and asks again with If-Modified-Since); stay far below 20 requests a second; credit MET Norway under CC BY 4.0 (the
 * Home screen shows it). The position is the fixed city centre, never a user position; no user input
 * reaches the upstream request and nothing about the reader is sent or stored.
 */
export const PUBLIC_WEATHER_PATH = '/api/public/weather';

const ENDPOINT = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';
/** City centre of Rajamahendravaram, already at the 4 decimals MET allows. Not a user position. */
const LAT = '17.0005';
const LON = '81.8040';
/** MET: outside the Nordic area the forecast updates every 6 hours; wait at least half of that. */
const EDGE_CACHE_SECONDS = 3 * 60 * 60;
/** The longest an Expires header can postpone asking, and the oldest answer that covers an outage. */
const MAX_AGE_MS = 6 * 60 * 60 * 1000;
const BROWSER_CACHE_SECONDS = 30 * 60;
const FETCH_TIMEOUT_MS = 6000;
const MAX_BYTES = 1_500_000;

export type WeatherCondition = 'clear' | 'partly' | 'cloudy' | 'rain' | 'thunder' | 'fog';

export interface Weather {
  readonly kind: 'weather';
  /** ISO 8601 UTC time of the forecast hour used. */
  readonly updatedAt: string;
  readonly tempC: number;
  readonly feelsLikeC?: number;
  readonly humidity: number;
  readonly windKmh: number;
  readonly condition: WeatherCondition | null;
  /** Rain expected in the next hour, in millimetres (one decimal), or null. */
  readonly rainMm: number | null;
}

export interface WeatherEnv {
  readonly FLAG_WEATHER?: string | undefined;
  readonly WEATHER_USER_AGENT?: string | undefined;
}

/** A symbol like `partlycloudy_day` as one of six plain conditions, or null when unknown. */
export function conditionFor(symbol: unknown): WeatherCondition | null {
  if (typeof symbol !== 'string' || !/^[a-z_]{1,60}$/.test(symbol)) return null;
  const base = symbol.replace(/_(day|night|polartwilight)$/, '');
  if (base.includes('thunder')) return 'thunder';
  if (base.includes('rain') || base.includes('shower') || base.includes('sleet')) return 'rain';
  if (base === 'clearsky' || base === 'fair') return 'clear';
  if (base === 'partlycloudy') return 'partly';
  if (base === 'cloudy') return 'cloudy';
  if (base === 'fog') return 'fog';
  return null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/**
 * The current hour of a Locationforecast "compact" reply, or null when it is not what we expect.
 * Only numbers and a plain symbol word are kept; nothing else from the reply is passed on.
 */
export function parseForecast(body: unknown): Weather | null {
  const series =
    isRecord(body) && isRecord(body['properties']) ? body['properties']['timeseries'] : null;
  const first: unknown = Array.isArray(series) ? series[0] : null;
  if (!isRecord(first) || typeof first['time'] !== 'string') return null;
  const time = Date.parse(first['time']);
  const data = first['data'];
  if (Number.isNaN(time) || !isRecord(data) || !isRecord(data['instant'])) return null;
  const details = data['instant']['details'];
  if (!isRecord(details)) return null;
  const temp = details['air_temperature'];
  const feels = details['apparent_air_temperature'];
  const humidity = details['relative_humidity'];
  const wind = details['wind_speed'];
  if (!finite(temp) || !finite(humidity) || !finite(wind)) return null;
  if (temp < -50 || temp > 60 || humidity < 0 || humidity > 100 || wind < 0 || wind > 120)
    return null;
  const next = isRecord(data['next_1_hours']) ? data['next_1_hours'] : data['next_6_hours'];
  const summary =
    isRecord(next) && isRecord(next['summary']) ? next['summary']['symbol_code'] : null;
  const nextDetails = isRecord(next) && isRecord(next['details']) ? next['details'] : null;
  const rain = nextDetails === null ? null : nextDetails['precipitation_amount'];
  return {
    kind: 'weather',
    updatedAt: new Date(time).toISOString(),
    tempC: Math.round(temp),
    ...(finite(feels) && feels >= -50 && feels <= 70 ? { feelsLikeC: Math.round(feels) } : {}),
    humidity: Math.round(humidity),
    windKmh: Math.round(wind * 3.6),
    condition: conditionFor(summary),
    rainMm: finite(rain) && rain >= 0 && rain < 500 ? Math.round(rain * 10) / 10 : null,
  };
}

/** An identifying agent: printable ASCII, a domain name in it, and not a generic placeholder. */
export function validUserAgent(value: string | undefined): value is string {
  return (
    value !== undefined &&
    value.length >= 8 &&
    value.length <= 200 &&
    /^[\x21-\x7e ]+$/.test(value) &&
    value.includes('.') &&
    !/^(mytestapp|test|curl|wget|mozilla)/i.test(value)
  );
}

export type WeatherFetcher = (url: string, init: RequestInit) => Promise<Response>;

function answer(weather: Weather): Response {
  return Response.json(weather, {
    headers: { 'Cache-Control': `public, max-age=${String(BROWSER_CACHE_SECONDS)}` },
  });
}

/** Wait three hours, or until MET's Expires when that is later (their terms), but never past six. */
function freshUntil(now: number, expires: string | null): number {
  const stated = Date.parse(expires ?? '');
  const least = now + EDGE_CACHE_SECONDS * 1000;
  return Number.isNaN(stated) ? least : Math.min(Math.max(least, stated), now + MAX_AGE_MS);
}

export async function handlePublicWeather(
  url: URL,
  env: WeatherEnv,
  fetcher: WeatherFetcher = (input, init) => fetch(input, init),
  store: Store<Weather> | null = null,
  now: () => number = Date.now,
): Promise<Response> {
  if (parseStrictQuery(url, []) === null) return publicError('INVALID_QUERY', 400);
  // Fails closed until the owner has accepted MET's terms and set both values (OQ-049).
  if (!envFlags(env).isEnabled('weather') || !validUserAgent(env.WEATHER_USER_AGENT)) {
    return publicError('CONTENT_UNAVAILABLE', 404);
  }
  const held = (await store?.read()) ?? null;
  if (held !== null && now() < held.freshUntil) return answer(held.value);
  const fallback = (): Response =>
    held !== null && now() - held.confirmedAt < MAX_AGE_MS
      ? answer(held.value)
      : publicError('CONTENT_UNAVAILABLE', 404);
  try {
    const since = held?.lastModified ?? null;
    const upstream = await fetcher(`${ENDPOINT}?lat=${LAT}&lon=${LON}`, {
      headers: {
        'User-Agent': env.WEATHER_USER_AGENT,
        Accept: 'application/json',
        ...(since === null ? {} : { 'If-Modified-Since': since }),
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      // A conditional request must reach MET; a first one may be answered by the edge cache.
      ...(since === null ? { cf: { cacheTtl: EDGE_CACHE_SECONDS, cacheEverything: true } } : {}),
    });
    const unchanged = upstream.status === 304 && held !== null;
    if (!unchanged && !upstream.ok) return fallback();
    const weather = unchanged
      ? held.value
      : parseForecast(JSON.parse((await upstream.text()).slice(0, MAX_BYTES)));
    if (weather === null) return fallback();
    const time = now();
    await store?.write({
      value: weather,
      confirmedAt: time,
      freshUntil: freshUntil(time, upstream.headers.get('Expires')),
      lastModified: upstream.headers.get('Last-Modified') ?? (unchanged ? since : null),
    });
    return answer(weather);
  } catch {
    return fallback();
  }
}
