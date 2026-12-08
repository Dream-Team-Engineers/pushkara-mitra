import { describe, expect, it } from 'vitest';
import type { Store, Stored } from '../../src/http/edgeCache';
import {
  conditionFor,
  handlePublicWeather,
  parseForecast,
  validUserAgent,
  type Weather,
  type WeatherFetcher,
} from '../../src/routes/weather';

/** A reply shaped like MET Norway Locationforecast 2.0 "compact" (values are synthetic). */
const reply = (details: Record<string, number> = {}): unknown => ({
  type: 'Feature',
  properties: {
    meta: { updated_at: '2026-11-28T12:00:00Z' },
    timeseries: [
      {
        time: '2026-11-28T13:00:00Z',
        data: {
          instant: {
            details: {
              air_temperature: 31.6,
              relative_humidity: 61.4,
              wind_speed: 3.3,
              ...details,
            },
          },
          next_1_hours: {
            summary: { symbol_code: 'partlycloudy_day' },
            details: { precipitation_amount: 0.24 },
          },
        },
      },
      { time: '2026-11-28T14:00:00Z', data: { instant: { details: { air_temperature: 99 } } } },
    ],
  },
});
const REPLY = reply();

const ENV = { FLAG_WEATHER: 'enabled', WEATHER_USER_AGENT: 'pushkaramitra.app team@example.org' };
const url = (query = ''): URL => new URL(`https://pushkaramitra.app/api/public/weather${query}`);
const okFetcher =
  (body: unknown, calls: { url: string; init: RequestInit }[] = []): WeatherFetcher =>
  (input, init) => {
    calls.push({ url: input, init });
    return Promise.resolve(Response.json(body));
  };

describe('parseForecast', () => {
  it('keeps the first hour, rounds it, and passes on nothing else', () => {
    expect(parseForecast(REPLY)).toEqual({
      kind: 'weather',
      updatedAt: '2026-11-28T13:00:00.000Z',
      tempC: 32,
      humidity: 61,
      windKmh: 12,
      condition: 'partly',
      rainMm: 0.2,
      highC: 32,
      lowC: 32,
      hourly: [{ time: '2026-11-28T13:00:00.000Z', tempC: 32, condition: 'partly' }],
      daily: [{ date: '2026-11-28', highC: 32, lowC: 32, condition: 'partly' }],
    });
  });

  it('groups the series into India-time days and passes on pressure and wind direction', () => {
    const hour = (time: string, temp: number, symbol: string): unknown => ({
      time,
      data: {
        instant: {
          details: {
            air_temperature: temp,
            relative_humidity: 70,
            wind_speed: 3,
            air_pressure_at_sea_level: 1011.6,
            wind_from_direction: 225.4,
          },
        },
        next_1_hours: { summary: { symbol_code: symbol }, details: { precipitation_amount: 0 } },
      },
    });
    const body = {
      properties: {
        timeseries: [
          hour('2026-12-08T04:00:00Z', 28, 'fair_day'),
          hour('2026-12-08T06:30:00Z', 32, 'partlycloudy_day'),
          hour('2026-12-08T20:00:00Z', 24, 'rain'),
          hour('2026-12-09T06:30:00Z', 33, 'lightrain'),
        ],
      },
    };
    const weather = parseForecast(body);
    expect(weather).toMatchObject({
      pressureHpa: 1012,
      windFromDeg: 225,
      highC: 32,
      lowC: 28,
    });
    expect(weather?.hourly).toHaveLength(4);
    expect(weather?.daily).toEqual([
      { date: '2026-12-08', highC: 32, lowC: 28, condition: 'partly' },
      { date: '2026-12-09', highC: 33, lowC: 24, condition: 'rain' },
    ]);
  });

  it('refuses a reply that is not shaped as expected or has impossible values', () => {
    expect(parseForecast(null)).toBeNull();
    expect(parseForecast({})).toBeNull();
    expect(parseForecast({ properties: { timeseries: [] } })).toBeNull();
    expect(parseForecast(reply({ air_temperature: 99 }))).toBeNull();
    expect(parseForecast(reply({ relative_humidity: 120 }))).toBeNull();
    const noHumidity = reply() as {
      properties: { timeseries: { data: { instant: { details: Record<string, unknown> } } }[] };
    };
    const first = noHumidity.properties.timeseries[0];
    if (first === undefined) throw new Error('fixture');
    delete first.data.instant.details['relative_humidity'];
    expect(parseForecast(noHumidity)).toBeNull();
  });
});

describe('conditionFor', () => {
  it('maps MET symbols to six plain conditions and ignores anything odd', () => {
    expect(conditionFor('clearsky_night')).toBe('clear');
    expect(conditionFor('fair_day')).toBe('clear');
    expect(conditionFor('partlycloudy_polartwilight')).toBe('partly');
    expect(conditionFor('cloudy')).toBe('cloudy');
    expect(conditionFor('lightrainshowers_day')).toBe('rain');
    expect(conditionFor('heavyrainandthunder')).toBe('thunder');
    expect(conditionFor('fog')).toBe('fog');
    expect(conditionFor('<script>')).toBeNull();
    expect(conditionFor(7)).toBeNull();
  });
});

describe('validUserAgent', () => {
  it('needs a domain and a contact, and refuses generic placeholders', () => {
    expect(validUserAgent('pushkaramitra.app team@example.org')).toBe(true);
    expect(validUserAgent(undefined)).toBe(false);
    expect(validUserAgent('')).toBe(false);
    expect(validUserAgent('MyTestApp/0.1 support@example.com')).toBe(false);
    expect(validUserAgent('nodomain')).toBe(false);
    expect(validUserAgent('bad\u0000agent.example')).toBe(false);
  });
});

describe('GET /api/public/weather', () => {
  it('answers 404 and never calls MET while the flag or the agent is missing', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    for (const env of [
      {},
      { FLAG_WEATHER: 'enabled' },
      { WEATHER_USER_AGENT: ENV.WEATHER_USER_AGENT },
      { FLAG_WEATHER: 'true', WEATHER_USER_AGENT: ENV.WEATHER_USER_AGENT },
      { FLAG_WEATHER: 'enabled', WEATHER_USER_AGENT: 'x' },
    ]) {
      const response = await handlePublicWeather(url(), env, okFetcher(REPLY, calls));
      expect(response.status).toBe(404);
    }
    expect(calls).toHaveLength(0);
  });

  it('asks MET for the fixed city centre with our agent and passes on the clean result', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const response = await handlePublicWeather(url(), ENV, okFetcher(REPLY, calls));
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=1800');
    expect(await response.json()).toMatchObject({
      kind: 'weather',
      tempC: 32,
      condition: 'partly',
    });
    expect(calls).toHaveLength(1);
    const asked = new URL(calls[0]?.url ?? '');
    expect(asked.origin + asked.pathname).toBe(
      'https://api.met.no/weatherapi/locationforecast/2.0/compact',
    );
    // At most 4 decimals, as MET requires, and the same two numbers every time.
    expect(asked.searchParams.get('lat')).toBe('17.0005');
    expect(asked.searchParams.get('lon')).toBe('81.8040');
    expect((calls[0]?.init.headers as Record<string, string> | undefined)?.['User-Agent']).toBe(
      ENV.WEATHER_USER_AGENT,
    );
  });

  it('takes no input: a query string is refused before any request', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const response = await handlePublicWeather(url('?lat=1&lon=2'), ENV, okFetcher(REPLY, calls));
    expect(response.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it('answers 404 when MET fails or sends something unexpected', async () => {
    const down: WeatherFetcher = () => Promise.resolve(new Response('no', { status: 503 }));
    expect((await handlePublicWeather(url(), ENV, down)).status).toBe(404);
    const broken: WeatherFetcher = () => Promise.reject(new Error('network'));
    expect((await handlePublicWeather(url(), ENV, broken)).status).toBe(404);
    expect((await handlePublicWeather(url(), ENV, okFetcher({ nope: 1 }))).status).toBe(404);
  });
});

describe('asking MET again', () => {
  const HOUR = 3_600_000;
  const memory = (): Store<Weather> => {
    let held: Stored<Weather> | null = null;
    return {
      read: () => Promise.resolve(held),
      write: (entry) => {
        held = entry;
        return Promise.resolve();
      },
    };
  };

  it('waits three hours, then sends If-Modified-Since and keeps the data on 304', async () => {
    const store = memory();
    const seen: (string | undefined)[] = [];
    let status = 200;
    const fetcher: WeatherFetcher = (_url, init) => {
      seen.push((init.headers as Record<string, string>)['If-Modified-Since']);
      return Promise.resolve(
        status === 200
          ? Response.json(REPLY, {
              headers: { 'Last-Modified': 'Sat, 28 Nov 2026 12:00:00 GMT' },
            })
          : new Response(null, { status }),
      );
    };
    let time = 0;
    const ask = () => handlePublicWeather(url(), ENV, fetcher, store, () => time);
    await ask();
    time = 2 * HOUR;
    await ask();
    expect(seen).toEqual([undefined]);
    time = 4 * HOUR;
    status = 304;
    expect(await (await ask()).json()).toMatchObject({ tempC: 32 });
    expect(seen).toEqual([undefined, 'Sat, 28 Nov 2026 12:00:00 GMT']);
    // MET down: the last answer covers up to six hours, then the strip says unavailable.
    status = 503;
    time = 8 * HOUR;
    expect((await ask()).status).toBe(200);
    time = 11 * HOUR;
    expect((await ask()).status).toBe(404);
  });
});
