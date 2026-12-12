import type { Store } from '../http/edgeCache';
import { publicError } from '../http/errors';
import { parseStrictQuery } from '../http/query';
import { envFlags } from '../flags';

/**
 * GET /api/public/alerts: recent warnings issued by the Andhra Pradesh State Disaster Management
 * Authority, read from NDMA's SACHET feed (Common Alerting Protocol). Off unless FLAG_ALERTS is
 * `enabled`. The Safety notices screen (/alerts), the Home banner and Conditions show it. Before
 * switching it on the owner decides how official alerts are labelled in an independent app and
 * records the feed's terms (OQ-051).
 *
 * The feed carries no expiry or area per item, so only the last six hours are passed on, with the
 * issue time, and an alert may concern a district far from the reader. Nothing about the reader is
 * sent or stored.
 */
export const PUBLIC_ALERTS_PATH = '/api/public/alerts';

const FEED_URL = 'https://sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml';
const LINK_PREFIX = 'https://sachet.ndma.gov.in/';
const ISSUER = '(Andhra Pradesh SDMA)';
const MAX_AGE_MS = 6 * 60 * 60 * 1000;
const CLOCK_SLACK_MS = 10 * 60 * 1000;
const CACHE_SECONDS = 5 * 60;
const FETCH_TIMEOUT_MS = 6000;
const MAX_BYTES = 700_000;
const MAX_ITEMS = 5;
const MAX_TITLE = 600;

export type AlertSeverity = 'extreme' | 'severe' | 'moderate' | 'minor';

export interface Alert {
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

const USER_AGENT = 'PushkaraMitra/1.0 (https://pushkaramitra.app)';
const GODAVARI_AREA =
  /East Godavari|Konaseema|West Godavari|Eluru|Kakinada|Rajahmundry|Rajamahendravaram|Kovvur|Godavari|Alluri|Andhra Pradesh|All India/i;
const MAX_CAP_FETCH = 4;

function decodeXmlText(raw: string): string {
  return raw
    .replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function tag(block: string, name: string): string {
  const match = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(block);
  return decodeXmlText(match?.[1] ?? '');
}

function normalizeSeverity(raw: string): AlertSeverity | undefined {
  const lower = raw.toLowerCase();
  if (lower === 'extreme') return 'extreme';
  if (lower === 'severe') return 'severe';
  if (lower === 'moderate') return 'moderate';
  if (lower === 'minor') return 'minor';
  return undefined;
}

export interface CapDetails {
  readonly expired: boolean;
  readonly relevantArea: boolean;
  readonly severity?: AlertSeverity;
  readonly area?: string;
  readonly headline?: string;
  readonly description?: string;
  readonly instruction?: string;
  readonly expiresAt?: string;
}

/**
 * Parses a CAP 1.2 `<alert>` XML document safely (no external entities) to extract expiry,
 * severity, affected districts, and safety instructions. Returns null if not a CAP `<alert>`.
 */
export function parseCapXml(xml: string, now: number): CapDetails | null {
  if (!/<alert[\s>]/i.test(xml)) return null;
  const infoBlocks = [...xml.matchAll(/<info\b[^>]*>([\s\S]*?)<\/info>/gi)].map((m) => m[1] ?? '');
  const info =
    infoBlocks.find((b) => /^en/i.test(tag(b, 'language'))) ??
    infoBlocks.find((b) => /^te/i.test(tag(b, 'language'))) ??
    infoBlocks[0] ??
    xml;

  const expiresRaw = tag(info, 'expires') || tag(xml, 'expires');
  const expiresMs = expiresRaw === '' ? Number.NaN : Date.parse(expiresRaw);
  const expired = !Number.isNaN(expiresMs) && now > expiresMs;

  const areaDesc = tag(info, 'areaDesc') || tag(xml, 'areaDesc');
  const relevantArea = areaDesc === '' || GODAVARI_AREA.test(areaDesc);
  const severity = normalizeSeverity(tag(info, 'severity'));
  const headline = tag(info, 'headline').slice(0, 300);
  const description = tag(info, 'description').slice(0, 500);
  const instruction = tag(info, 'instruction').slice(0, 400);

  return {
    expired,
    relevantArea,
    ...(severity === undefined ? {} : { severity }),
    ...(areaDesc === '' ? {} : { area: areaDesc.slice(0, 180) }),
    ...(headline === '' ? {} : { headline }),
    ...(description === '' ? {} : { description }),
    ...(instruction === '' ? {} : { instruction }),
    ...(!Number.isNaN(expiresMs) ? { expiresAt: new Date(expiresMs).toISOString() } : {}),
  };
}

/** Andhra Pradesh items from the last six hours, newest first, one per distinct text. */
export function parseAlerts(xml: string, now: number): readonly Alert[] {
  const found: Alert[] = [];
  for (const match of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const block = match[1] ?? '';
    if (!tag(block, 'author').includes(ISSUER)) continue;
    const title = tag(block, 'title');
    const url = tag(block, 'link');
    const id = tag(block, 'guid');
    const issued = Date.parse(tag(block, 'pubDate'));
    if (title === '' || title.length > MAX_TITLE || id === '') continue;
    if (!url.startsWith(LINK_PREFIX)) continue;
    if (Number.isNaN(issued) || now - issued > MAX_AGE_MS || issued - now > CLOCK_SLACK_MS)
      continue;
    found.push({
      id,
      title,
      source: 'Andhra Pradesh SDMA (NDMA SACHET)',
      url,
      issuedAt: new Date(issued).toISOString(),
    });
  }
  const seen = new Set<string>();
  return found
    .sort((a, b) => Date.parse(b.issuedAt) - Date.parse(a.issuedAt))
    .filter((alert) => {
      if (seen.has(alert.title)) return false;
      seen.add(alert.title);
      return true;
    })
    .slice(0, MAX_ITEMS);
}

export type AlertFetcher = (url: string, init: RequestInit) => Promise<Response>;

function answer(items: readonly Alert[], fetchedAt: number): Response {
  return Response.json(
    { kind: 'alerts', fetchedAt: new Date(fetchedAt).toISOString(), items },
    { headers: { 'Cache-Control': `public, max-age=${String(CACHE_SECONDS)}` } },
  );
}

export async function handlePublicAlerts(
  url: URL,
  env: object,
  fetcher: AlertFetcher = (input, init) => fetch(input, init),
  store: Store<readonly Alert[]> | null = null,
  now: () => number = Date.now,
): Promise<Response> {
  if (parseStrictQuery(url, []) === null) return publicError('INVALID_QUERY', 400);
  if (!envFlags(env).isEnabled('alerts')) return publicError('CONTENT_UNAVAILABLE', 404);
  const held = (await store?.read()) ?? null;
  if (held !== null && now() < held.freshUntil) return answer(held.value, held.confirmedAt);
  try {
    const upstream = await fetcher(FEED_URL, {
      headers: { Accept: 'application/rss+xml, application/xml, text/xml' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      cf: { cacheTtl: CACHE_SECONDS, cacheEverything: true },
    });
    const xml = upstream.ok ? (await upstream.text()).slice(0, MAX_BYTES) : '';
    // An empty list means "no recent alert", so it is only said when the feed really was read.
    if (!xml.includes('<channel>')) return publicError('CONTENT_UNAVAILABLE', 404);
    const time = now();
    const parsed = parseAlerts(xml, time);
    const enriched = await Promise.all(
      parsed.slice(0, MAX_CAP_FETCH).map(async (alert): Promise<Alert | null> => {
        try {
          const capRes = await fetcher(alert.url, {
            headers: { Accept: 'application/xml, text/xml', 'User-Agent': USER_AGENT },
            signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
            cf: { cacheTtl: CACHE_SECONDS, cacheEverything: true },
          });
          if (!capRes.ok) return alert;
          const cap = parseCapXml((await capRes.text()).slice(0, 120_000), time);
          if (cap === null) return alert;
          if (cap.expired || !cap.relevantArea) return null;
          return {
            ...alert,
            ...(cap.headline !== undefined && cap.headline.length > 0
              ? { title: cap.headline }
              : {}),
            ...(cap.severity === undefined ? {} : { severity: cap.severity }),
            ...(cap.area === undefined ? {} : { area: cap.area }),
            ...(cap.description === undefined ? {} : { description: cap.description }),
            ...(cap.instruction === undefined ? {} : { instruction: cap.instruction }),
            ...(cap.expiresAt === undefined ? {} : { expiresAt: cap.expiresAt }),
          };
        } catch {
          return alert;
        }
      }),
    );
    const items = enriched.filter((entry): entry is Alert => entry !== null);
    await store?.write({
      value: items,
      confirmedAt: time,
      freshUntil: time + CACHE_SECONDS * 1000,
      lastModified: null,
    });
    return answer(items, time);
  } catch {
    return publicError('CONTENT_UNAVAILABLE', 404);
  }
}
