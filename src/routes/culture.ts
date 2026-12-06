import type { Store } from '../http/edgeCache';
import { publicError } from '../http/errors';
import { parseStrictQuery } from '../http/query';
import { commonsFileFromUrl, fetchCommonsMeta, mediaProxyPath } from './media';

/**
 * GET /api/public/culture?lang=en|te|hi: concise heritage and sacred-place summaries fetched
 * server-side from the Wikimedia REST API (Wikipedia, CC BY-SA 4.0).
 *
 * Security & privacy:
 * - Only fixed, allow-listed article slugs are fetched; user input never reaches upstream URLs.
 * - Plain text only (title, description, extract) and https wikipedia.org URLs are passed on;
 *   remote thumbnails are omitted so page CSP stays `img-src 'self' data:`.
 * - Cached 24 hours in Worker memory and Cloudflare edge cache (polite Wikimedia API usage).
 * - One failing or missing article never breaks the rest.
 */
export const PUBLIC_CULTURE_PATH = '/api/public/culture';

export type CultureLocale = 'en' | 'te' | 'hi';

export interface CultureImage {
  readonly src: string;
  readonly alt: string;
  readonly artist: string;
  readonly license: string;
  readonly licenseUrl: string | null;
  readonly commonsUrl: string;
}

export interface CultureArticle {
  readonly id: string;
  readonly lang: CultureLocale;
  readonly title: string;
  readonly description: string | null;
  readonly extract: string;
  readonly source: string;
  readonly url: string;
  readonly image?: CultureImage;
}

export interface CultureTopic {
  readonly id: string;
  readonly lang: CultureLocale;
  readonly slug: string;
}

export const CULTURE_TOPICS: Readonly<Record<CultureLocale, readonly CultureTopic[]>> = {
  en: [
    { id: 'pushkaram', lang: 'en', slug: 'Godavari_Pushkaram' },
    { id: 'rajahmundry', lang: 'en', slug: 'Rajahmundry' },
    { id: 'godavari', lang: 'en', slug: 'Godavari_River' },
    { id: 'barrage', lang: 'en', slug: 'Dowleswaram_Barrage' },
  ],
  te: [
    { id: 'pushkaram', lang: 'te', slug: 'గోదావరి_పుష్కరాలు' },
    { id: 'rajahmundry', lang: 'te', slug: 'రాజమహేంద్రవరం' },
    { id: 'godavari', lang: 'te', slug: 'గోదావరి_నది' },
    { id: 'barrage', lang: 'te', slug: 'సర్_ఆర్థర్_కాటన్_ఆనకట్ట' },
  ],
  hi: [
    { id: 'godavari', lang: 'hi', slug: 'गोदावरी_नदी' },
    { id: 'rajahmundry', lang: 'hi', slug: 'राजमुंदरी' },
    { id: 'east-godavari', lang: 'hi', slug: 'पूर्व_गोदावरी_ज़िला' },
    { id: 'pushkaram', lang: 'en', slug: 'Godavari_Pushkaram' },
  ],
};

const USER_AGENT = 'PushkaraMitra/1.0 (https://pushkaramitra.app)';
const CACHE_SECONDS = 24 * 60 * 60;
const OUTAGE_MS = 48 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 6000;
const MAX_BYTES = 100_000;
const MAX_EXTRACT = 700;
const MAX_TITLE = 160;
const MAX_DESCRIPTION = 220;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const clean = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';

function isWikiHttps(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' && parsed.hostname.endsWith('.wikipedia.org');
  } catch {
    return false;
  }
}

/** Parses one Wikimedia REST `/page/summary/{title}` JSON payload, or returns null when unusable. */
export function parseWikiSummary(body: unknown, topic: CultureTopic): CultureArticle | null {
  if (!isRecord(body)) return null;
  const title = clean(body['title'], MAX_TITLE);
  const extract = clean(body['extract'], MAX_EXTRACT);
  if (title === '' || extract === '') return null;
  const description = clean(body['description'], MAX_DESCRIPTION);
  const urls = isRecord(body['content_urls']) ? body['content_urls'] : null;
  const desktop = urls !== null && isRecord(urls['desktop']) ? urls['desktop'] : null;
  const rawUrl = desktop?.['page'];
  const fallbackUrl = `https://${topic.lang}.wikipedia.org/wiki/${encodeURIComponent(topic.slug)}`;
  const url = isWikiHttps(rawUrl) ? rawUrl : fallbackUrl;
  const thumb = isRecord(body['thumbnail']) ? body['thumbnail']['source'] : null;
  const orig = isRecord(body['originalimage']) ? body['originalimage']['source'] : null;
  const file = commonsFileFromUrl(thumb) ?? commonsFileFromUrl(orig);
  return {
    id: `${topic.lang}-${topic.id}`,
    lang: topic.lang,
    title,
    description: description === '' ? null : description,
    extract,
    source: 'Wikipedia (CC BY-SA 4.0)',
    url,
    ...(file === null
      ? {}
      : {
          image: {
            src: mediaProxyPath(file, 640),
            alt: title,
            artist: 'Wikimedia Commons contributor',
            license: 'CC / Wikimedia Commons',
            licenseUrl: null,
            commonsUrl: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replaceAll(' ', '_'))}`,
          },
        }),
  };
}

export type CultureFetcher = (url: string, init: RequestInit) => Promise<Response>;

function withoutImage(article: CultureArticle): CultureArticle {
  return {
    id: article.id,
    lang: article.lang,
    title: article.title,
    description: article.description,
    extract: article.extract,
    source: article.source,
    url: article.url,
  };
}

async function fetchTopic(
  topic: CultureTopic,
  fetcher: CultureFetcher,
): Promise<CultureArticle | null> {
  const endpoint = `https://${topic.lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(topic.slug)}`;
  const response = await fetcher(endpoint, {
    headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    cf: { cacheTtl: CACHE_SECONDS, cacheEverything: true },
  });
  if (!response.ok) return null;
  const text = (await response.text()).slice(0, MAX_BYTES);
  const article = parseWikiSummary(JSON.parse(text), topic);
  if (article === null || article.image === undefined) return article;
  const file = new URL(article.image.src, 'https://pushkaramitra.app').searchParams.get('file');
  if (file === null) return article;
  try {
    const meta = await fetchCommonsMeta(file, 640, fetcher);
    if (meta === null) {
      // Omit image if per-file licence cannot be verified against the CC allow-list.
      return withoutImage(article);
    }
    return {
      ...article,
      image: {
        src: mediaProxyPath(file, 640),
        alt: article.title,
        artist: meta.artist,
        license: meta.license,
        licenseUrl: meta.licenseUrl,
        commonsUrl: meta.commonsUrl,
      },
    };
  } catch {
    return withoutImage(article);
  }
}

const BROWSER_CACHE_SECONDS = 5 * 60;

function answer(
  lang: CultureLocale,
  items: readonly CultureArticle[],
  fetchedAt: number,
): Response {
  return Response.json(
    { kind: 'culture', lang, fetchedAt: new Date(fetchedAt).toISOString(), items },
    { headers: { 'Cache-Control': `public, max-age=${String(BROWSER_CACHE_SECONDS)}` } },
  );
}

function parseLocale(raw: string | undefined): CultureLocale | null {
  if (raw === undefined) return 'en';
  if (raw === 'en' || raw === 'te' || raw === 'hi') return raw;
  return null;
}

export async function handlePublicCulture(
  url: URL,
  fetcher: CultureFetcher = (input, init) => fetch(input, init),
  stores: Partial<Record<CultureLocale, Store<readonly CultureArticle[]>>> | null = null,
  now: () => number = Date.now,
): Promise<Response> {
  const query = parseStrictQuery(url, ['lang']);
  if (query === null) return publicError('INVALID_QUERY', 400);
  const lang = parseLocale(query.get('lang'));
  if (lang === null) return publicError('INVALID_QUERY', 400);

  const store = stores?.[lang] ?? null;
  const held = (await store?.read()) ?? null;
  if (held !== null && now() < held.freshUntil) return answer(lang, held.value, held.confirmedAt);

  const topics = CULTURE_TOPICS[lang];
  const results = await Promise.allSettled(topics.map((topic) => fetchTopic(topic, fetcher)));
  const items = results.flatMap((result) =>
    result.status === 'fulfilled' && result.value !== null ? [result.value] : [],
  );
  const time = now();
  if (items.length === 0) {
    return held !== null && time - held.confirmedAt < OUTAGE_MS
      ? answer(lang, held.value, held.confirmedAt)
      : publicError('CONTENT_UNAVAILABLE', 404);
  }
  await store?.write({
    value: items,
    confirmedAt: time,
    freshUntil: time + CACHE_SECONDS * 1000,
    lastModified: null,
  });
  return answer(lang, items, time);
}
