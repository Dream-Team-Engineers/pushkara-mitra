import type { Store } from '../http/edgeCache';
import { publicError } from '../http/errors';
import { parseStrictQuery } from '../http/query';
import { envFlags } from '../flags';

/**
 * GET /api/public/river: the latest official river gauge readings for the two Godavari stations at
 * Rajamahendravaram (Rajahmundry) and Dowleswaram, with the warning and danger levels the Central
 * Water Commission (CWC) publishes for them, so the Conditions screen can show a river meter that is
 * not only a volunteer's word.
 *
 * Why a feed variable and no hard-coded CWC address: CWC publishes these readings in its daily flood
 * bulletin (PDF) and on its flood forecasting site, neither of which documents a machine-readable
 * interface or terms for reuse by an independent app. This route therefore reads a small JSON feed
 * whose address the owner sets in RIVER_FEED_URL (for example a file a staff member or a script
 * publishes from the bulletin), and stays off until the owner has decided how official readings are
 * labelled and recorded the source's terms (OQ-053). It fails closed: with the flag off, the address
 * missing or not https, or no fresh reading, it answers 404 and the screen falls back to volunteer
 * reports or "No data". Nothing about the reader is sent or stored and no user input reaches upstream.
 *
 * Second source, for when no feed address is set: staff copy the morning bulletin's readings into the
 * CMS Google Sheet tab `river_gauge`, the 15-minute cron stores them in D1 (cms_river_gauge, migration
 * 0017), and this route reads them from there. The same freshness and plausibility checks apply, so a
 * row nobody updated stops showing after 12 hours. The flag still decides whether anything is shown.
 *
 * Feed contract (JSON): { stations: [{ id, levelM, warningM, dangerM, trend?, observedAt }] } where id
 * is `rajahmundry` or `dowleswaram`, levels are metres, and observedAt is an ISO 8601 time.
 * The level words come from the gauge's own thresholds: below warning = normal, from warning up to
 * danger = rising, from danger up = high. They are an information aid, never a flood warning.
 */
export const PUBLIC_RIVER_PATH = '/api/public/river';

export type RiverStationId = 'rajahmundry' | 'dowleswaram';
export type RiverStatus = 'low' | 'moderate' | 'high';
export type RiverTrend = 'rising' | 'steady' | 'falling';

export interface RiverReading {
  readonly id: RiverStationId;
  readonly name: string;
  readonly levelM: number;
  readonly warningM: number;
  readonly dangerM: number;
  readonly trend: RiverTrend | null;
  /** ISO 8601 UTC. */
  readonly observedAt: string;
  readonly status: RiverStatus;
}

export interface RiverEnv {
  readonly FLAG_RIVER?: string | undefined;
  readonly RIVER_FEED_URL?: string | undefined;
}

const STATION_NAMES: Readonly<Record<RiverStationId, string>> = {
  rajahmundry: 'Rajahmundry (Godavari)',
  dowleswaram: 'Dowleswaram (Godavari)',
};
/** A reading older than this is not shown as current. The bulletin is issued every morning. */
const MAX_AGE_MS = 12 * 60 * 60 * 1000;
const CLOCK_SLACK_MS = 10 * 60 * 1000;
const CACHE_SECONDS = 15 * 60;
const OUTAGE_MS = MAX_AGE_MS;
const FETCH_TIMEOUT_MS = 6000;
const MAX_BYTES = 50_000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const isStation = (value: unknown): value is RiverStationId =>
  value === 'rajahmundry' || value === 'dowleswaram';

/** The three-step word for a level against the gauge's own warning and danger levels. */
export function statusFor(levelM: number, warningM: number, dangerM: number): RiverStatus {
  if (levelM >= dangerM) return 'high';
  if (levelM >= warningM) return 'moderate';
  return 'low';
}

/** An https address only: the feed address is owner-set, but a typo must not send us to http. */
export function validFeedUrl(value: string | undefined): value is string {
  if (value === undefined || value.length > 300) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' && parsed.username === '' && parsed.password === '';
  } catch {
    return false;
  }
}

/**
 * Fresh, plausible readings for the two stations, one each, in a fixed order. Anything that is not
 * shaped as expected, is stale, is dated in the future, or has an impossible level is left out.
 */
export function parseRiverFeed(body: unknown, now: number): readonly RiverReading[] {
  const stations = isRecord(body) ? body['stations'] : null;
  if (!Array.isArray(stations)) return [];
  const found = new Map<RiverStationId, RiverReading>();
  for (const entry of stations) {
    if (!isRecord(entry) || !isStation(entry['id']) || found.has(entry['id'])) continue;
    const level = entry['levelM'];
    const warning = entry['warningM'];
    const danger = entry['dangerM'];
    const observed =
      typeof entry['observedAt'] === 'string' ? Date.parse(entry['observedAt']) : NaN;
    if (!finite(level) || !finite(warning) || !finite(danger) || Number.isNaN(observed)) continue;
    if (level < -5 || level > 100 || warning <= 0 || warning > 100 || danger < warning) continue;
    if (danger > 100 || observed > now + CLOCK_SLACK_MS || now - observed > MAX_AGE_MS) continue;
    const trend = entry['trend'];
    found.set(entry['id'], {
      id: entry['id'],
      name: STATION_NAMES[entry['id']],
      levelM: Math.round(level * 100) / 100,
      warningM: Math.round(warning * 100) / 100,
      dangerM: Math.round(danger * 100) / 100,
      trend: trend === 'rising' || trend === 'steady' || trend === 'falling' ? trend : null,
      observedAt: new Date(observed).toISOString(),
      status: statusFor(level, warning, danger),
    });
  }
  return (['rajahmundry', 'dowleswaram'] as const).flatMap((id) => {
    const reading = found.get(id);
    return reading === undefined ? [] : [reading];
  });
}

export type RiverFetcher = (url: string, init: RequestInit) => Promise<Response>;

interface GaugeRow {
  readonly station: string;
  readonly level_m: number;
  readonly warning_m: number;
  readonly danger_m: number;
  readonly trend: string | null;
  readonly observed_at: string;
}

/**
 * Readings the Sheet sync stored, shaped as the feed contract so they pass the same checks. A missing
 * table (migration 0017 not applied) or any read error gives no readings, never an error page.
 */
export async function readStoredRiver(
  db: D1Database,
  now: number,
): Promise<readonly RiverReading[]> {
  try {
    const { results } = await db
      .prepare(
        'SELECT station, level_m, warning_m, danger_m, trend, observed_at FROM cms_river_gauge',
      )
      .all<GaugeRow>();
    const stations = results.map((row) => ({
      id: row.station,
      levelM: row.level_m,
      warningM: row.warning_m,
      dangerM: row.danger_m,
      trend: row.trend,
      observedAt: row.observed_at,
    }));
    return parseRiverFeed({ stations }, now);
  } catch {
    return [];
  }
}

function answer(items: readonly RiverReading[], fetchedAt: number): Response {
  return Response.json(
    { kind: 'river', fetchedAt: new Date(fetchedAt).toISOString(), items },
    { headers: { 'Cache-Control': `public, max-age=${String(CACHE_SECONDS)}` } },
  );
}

export async function handlePublicRiver(
  url: URL,
  env: RiverEnv,
  fetcher: RiverFetcher = (input, init) => fetch(input, init),
  store: Store<readonly RiverReading[]> | null = null,
  now: () => number = Date.now,
  db: D1Database | null = null,
): Promise<Response> {
  if (parseStrictQuery(url, []) === null) return publicError('INVALID_QUERY', 400);
  // Fails closed until the owner has decided the labelling and recorded the source terms (OQ-053).
  if (!envFlags(env).isEnabled('river')) return publicError('CONTENT_UNAVAILABLE', 404);
  if (!validFeedUrl(env.RIVER_FEED_URL)) {
    if (db === null) return publicError('CONTENT_UNAVAILABLE', 404);
    const time = now();
    const items = await readStoredRiver(db, time);
    return items.length === 0 ? publicError('CONTENT_UNAVAILABLE', 404) : answer(items, time);
  }
  const held = (await store?.read()) ?? null;
  if (held !== null && now() < held.freshUntil) return answer(held.value, held.confirmedAt);
  const fallback = (): Response => {
    // Re-check age: a held list older than the staleness limit must not be shown as current.
    const fresh =
      held === null
        ? []
        : held.value.filter((item) => now() - Date.parse(item.observedAt) <= MAX_AGE_MS);
    return held !== null && now() - held.confirmedAt < OUTAGE_MS && fresh.length > 0
      ? answer(fresh, held.confirmedAt)
      : publicError('CONTENT_UNAVAILABLE', 404);
  };
  try {
    const upstream = await fetcher(env.RIVER_FEED_URL, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      redirect: 'error',
    });
    if (!upstream.ok) return fallback();
    const items = parseRiverFeed(JSON.parse((await upstream.text()).slice(0, MAX_BYTES)), now());
    if (items.length === 0) return fallback();
    const time = now();
    await store?.write({
      value: items,
      confirmedAt: time,
      freshUntil: time + CACHE_SECONDS * 1000,
      lastModified: null,
    });
    return answer(items, time);
  } catch {
    return fallback();
  }
}
