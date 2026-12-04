import type { Store } from '../http/edgeCache';
import { publicError } from '../http/errors';
import { parseStrictQuery } from '../http/query';
import type { CultureImage, CultureLocale } from './culture';
import { commonsFileFromUrl, fetchCommonsMeta, mediaProxyPath } from './media';
import { distanceFromGhatKm } from './stays';

/**
 * GET /api/public/landmarks?lang=en|te|hi: rich, image-backed place cards for Godavari
 * Pushkaralu landmarks, bridges, ghats and temples around Rajamahendravaram & Kovvur.
 *
 * Sources: Wikipedia REST `/page/summary/` (CC BY-SA 4.0) + Wikimedia Commons `imageinfo`
 * (per-file CC0/PD/CC-BY/CC-BY-SA verified before inclusion; photos served same-origin via
 * `/api/public/media`). Zero user input or location reaches upstream servers.
 */
export const PUBLIC_LANDMARKS_PATH = '/api/public/landmarks';

export type LandmarkCategory = 'temple' | 'heritage' | 'ghat' | 'town';

export interface LandmarkSeed {
  readonly id: string;
  readonly category: LandmarkCategory;
  readonly lat: number;
  readonly lng: number;
  readonly slugs: Readonly<Partial<Record<CultureLocale, string>>> & { readonly en: string };
  readonly fallbackImage?: string;
}

export interface LandmarkCard {
  readonly id: string;
  readonly category: LandmarkCategory;
  readonly lang: CultureLocale;
  readonly langFallback: boolean;
  readonly title: string;
  readonly description: string | null;
  readonly extract: string;
  readonly lat: number;
  readonly lng: number;
  readonly distanceKm: number;
  readonly source: string;
  readonly url: string;
  readonly image: CultureImage | null;
}

export const LANDMARK_SEEDS: readonly LandmarkSeed[] = [
  {
    id: 'arch-bridge',
    category: 'heritage',
    lat: 16.995,
    lng: 81.771,
    slugs: {
      en: 'Godavari_Arch_Bridge',
      te: 'గోదావరి_ఆర్చ్_వంతెన',
    },
    fallbackImage: 'Archbridgegodavari.JPG',
  },
  {
    id: 'havelock-bridge',
    category: 'heritage',
    lat: 16.997,
    lng: 81.767,
    slugs: {
      en: 'Old_Godavari_Bridge',
      te: 'హేవ్_లాక్_వంతెన',
    },
    fallbackImage: 'Godavari Bridge.jpg',
  },
  {
    id: 'barrage',
    category: 'heritage',
    lat: 16.9363,
    lng: 81.762,
    slugs: {
      en: 'Dowleswaram_Barrage',
      te: 'సర్_ఆర్థర్_కాటన్_ఆనకట్ట',
    },
    fallbackImage: 'Dowleswaram Barrage.jpg',
  },
  {
    id: 'kovvur',
    category: 'town',
    lat: 17.0167,
    lng: 81.7333,
    slugs: {
      en: 'Kovvur',
      te: 'కొవ్వూరు',
    },
    fallbackImage: 'Kovvur shivalayam 02.jpg',
  },
  {
    id: 'ryali',
    category: 'temple',
    lat: 16.826,
    lng: 81.832,
    slugs: {
      en: 'Ryali',
      te: 'ర్యాలి_(ఆత్రేయపురం)',
    },
    fallbackImage: 'Gopuram of Ryali temple, East Godavari district, Andhra Pradesh.JPG',
  },
  {
    id: 'draksharama',
    category: 'temple',
    lat: 16.792,
    lng: 82.0633,
    slugs: {
      en: 'Draksharama',
      te: 'ద్రాక్షారామం',
    },
    fallbackImage: 'Draksharama temple, Draksharamam.jpg',
  },
  {
    id: 'antarvedi',
    category: 'temple',
    lat: 16.3333,
    lng: 81.7333,
    slugs: {
      en: 'Antarvedi',
      te: 'అంతర్వేది',
    },
    fallbackImage: 'Antarvedi temple on the banks of Godavari in Andhra pradesh.jpg',
  },
  {
    id: 'pattiseema',
    category: 'ghat',
    lat: 17.2186,
    lng: 81.6358,
    slugs: {
      en: 'Pattiseema',
      te: 'పట్టిసీమ',
    },
  },
];

const USER_AGENT = 'PushkaraMitra/1.0 (https://pushkaramitra.app)';
const CACHE_SECONDS = 24 * 60 * 60;
const BROWSER_CACHE_SECONDS = 15 * 60;
const OUTAGE_MS = 48 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 6000;
const MAX_BYTES = 100_000;
const MAX_EXTRACT = 650;

export type LandmarkFetcher = (url: string, init: RequestInit) => Promise<Response>;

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

interface RawSummary {
  readonly title: string;
  readonly description: string | null;
  readonly extract: string;
  readonly url: string;
  readonly wikiFile: string | null;
}

async function fetchSummary(
  lang: CultureLocale,
  slug: string,
  fetcher: LandmarkFetcher,
): Promise<RawSummary | null> {
  const endpoint = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(slug)}`;
  try {
    const response = await fetcher(endpoint, {
      headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      cf: { cacheTtl: CACHE_SECONDS, cacheEverything: true },
    });
    if (!response.ok) return null;
    const body: unknown = JSON.parse((await response.text()).slice(0, MAX_BYTES));
    if (!isRecord(body)) return null;
    const title = clean(body['title'], 160);
    const extract = clean(body['extract'], MAX_EXTRACT);
    if (title === '' || extract === '') return null;
    const description = clean(body['description'], 220);
    const urls = isRecord(body['content_urls']) ? body['content_urls'] : null;
    const desktop = urls !== null && isRecord(urls['desktop']) ? urls['desktop'] : null;
    const rawUrl = desktop?.['page'];
    const fallbackUrl = `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(slug)}`;
    const thumb = isRecord(body['thumbnail']) ? body['thumbnail']['source'] : null;
    const orig = isRecord(body['originalimage']) ? body['originalimage']['source'] : null;
    return {
      title,
      description: description === '' ? null : description,
      extract,
      url: isWikiHttps(rawUrl) ? rawUrl : fallbackUrl,
      wikiFile: commonsFileFromUrl(thumb) ?? commonsFileFromUrl(orig),
    };
  } catch {
    return null;
  }
}

async function buildLandmark(
  seed: LandmarkSeed,
  lang: CultureLocale,
  fetcher: LandmarkFetcher,
): Promise<LandmarkCard | null> {
  const preferredSlug = seed.slugs[lang];
  let summary =
    preferredSlug === undefined ? null : await fetchSummary(lang, preferredSlug, fetcher);
  let langFallback = false;
  let actualLang: CultureLocale = lang;

  if (summary === null && lang !== 'en') {
    summary = await fetchSummary('en', seed.slugs.en, fetcher);
    langFallback = summary !== null;
    actualLang = 'en';
  }
  if (summary === null) return null;

  const imageFile = summary.wikiFile ?? seed.fallbackImage ?? null;
  let image: CultureImage | null = null;
  if (imageFile !== null) {
    try {
      const meta = await fetchCommonsMeta(imageFile, 640, fetcher);
      if (meta !== null) {
        image = {
          src: mediaProxyPath(imageFile, 640),
          alt: summary.title,
          artist: meta.artist,
          license: meta.license,
          licenseUrl: meta.licenseUrl,
          commonsUrl: meta.commonsUrl,
        };
      }
    } catch {
      image = null;
    }
  }

  return {
    id: seed.id,
    category: seed.category,
    lang: actualLang,
    langFallback,
    title: summary.title,
    description: summary.description,
    extract: summary.extract,
    lat: seed.lat,
    lng: seed.lng,
    distanceKm: distanceFromGhatKm(seed.lat, seed.lng),
    source: 'Wikipedia (CC BY-SA 4.0)',
    url: summary.url,
    image,
  };
}

function parseLocale(raw: string | undefined): CultureLocale | null {
  if (raw === undefined) return 'en';
  if (raw === 'en' || raw === 'te' || raw === 'hi') return raw;
  return null;
}

function answer(lang: CultureLocale, items: readonly LandmarkCard[], fetchedAt: number): Response {
  return Response.json(
    { kind: 'landmarks', lang, fetchedAt: new Date(fetchedAt).toISOString(), items },
    { headers: { 'Cache-Control': `public, max-age=${String(BROWSER_CACHE_SECONDS)}` } },
  );
}

export async function handlePublicLandmarks(
  url: URL,
  fetcher: LandmarkFetcher = (input, init) => fetch(input, init),
  stores: Partial<Record<CultureLocale, Store<readonly LandmarkCard[]>>> | null = null,
  now: () => number = Date.now,
): Promise<Response> {
  const query = parseStrictQuery(url, ['lang']);
  if (query === null) return publicError('INVALID_QUERY', 400);
  const lang = parseLocale(query.get('lang'));
  if (lang === null) return publicError('INVALID_QUERY', 400);

  const store = stores?.[lang] ?? null;
  const held = (await store?.read()) ?? null;
  if (held !== null && now() < held.freshUntil) return answer(lang, held.value, held.confirmedAt);

  const results = await Promise.allSettled(
    LANDMARK_SEEDS.map((seed) => buildLandmark(seed, lang, fetcher)),
  );
  const items = results
    .flatMap((result) =>
      result.status === 'fulfilled' && result.value !== null ? [result.value] : [],
    )
    .sort((a, b) => a.distanceKm - b.distanceKm);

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
