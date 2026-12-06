import type { Locale } from '../i18n/i18n';
import { createResource, type Resource } from './resource';
import { useResource } from './useResource';

/**
 * Client for GET /api/public/culture?lang=en|te|hi (Wikipedia summaries fetched and cached by the
 * Worker under CC BY-SA 4.0). Returns null on 404 so screens fall back to offline notes.
 */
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
  readonly lang: Locale;
  readonly title: string;
  readonly description: string | null;
  readonly extract: string;
  readonly source: string;
  readonly url: string;
  readonly image?: CultureImage;
}

const CULTURE_PATH = '/api/public/culture';
const REQUEST_TIMEOUT_MS = 8000;
const HOUR = 60 * 60_000;

function isHttps(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

export function isCultureImage(value: unknown): value is CultureImage {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r['src'] === 'string' &&
    r['src'].startsWith('/api/public/media?') &&
    typeof r['alt'] === 'string' &&
    typeof r['artist'] === 'string' &&
    typeof r['license'] === 'string' &&
    (r['licenseUrl'] === null ||
      (typeof r['licenseUrl'] === 'string' && isHttps(r['licenseUrl']))) &&
    typeof r['commonsUrl'] === 'string' &&
    isHttps(r['commonsUrl'])
  );
}

export function isCultureArticle(value: unknown): value is CultureArticle {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r['id'] === 'string' &&
    r['id'] !== '' &&
    (r['lang'] === 'en' || r['lang'] === 'te' || r['lang'] === 'hi') &&
    typeof r['title'] === 'string' &&
    r['title'] !== '' &&
    (r['description'] === null || typeof r['description'] === 'string') &&
    typeof r['extract'] === 'string' &&
    r['extract'] !== '' &&
    typeof r['source'] === 'string' &&
    r['source'] !== '' &&
    typeof r['url'] === 'string' &&
    isHttps(r['url']) &&
    (r['image'] === undefined || isCultureImage(r['image']))
  );
}

/** Wikipedia summaries for one language, or null when unavailable (404). */
export async function fetchCulture(
  lang: Locale,
  request: typeof fetch = (input, init) => fetch(input, init),
): Promise<readonly CultureArticle[] | null> {
  const response = await request(`${CULTURE_PATH}?lang=${lang}`, {
    method: 'GET',
    credentials: 'omit',
    cache: 'no-cache',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (response.status === 404) return null;
  if (response.status !== 200) throw new Error(`Culture failed: ${String(response.status)}`);
  const body: unknown = await response.json();
  const items = (body as { items?: unknown } | null)?.items;
  if (!Array.isArray(items) || !items.every(isCultureArticle)) {
    throw new Error('Culture does not match its contract');
  }
  return items;
}

export const cultureResources: Readonly<
  Record<Locale, Resource<readonly CultureArticle[] | null>>
> = {
  en: createResource(() => fetchCulture('en'), 12 * HOUR),
  te: createResource(() => fetchCulture('te'), 12 * HOUR),
  hi: createResource(() => fetchCulture('hi'), 12 * HOUR),
};

/** Live Wikipedia heritage summaries for the active language, or null until ready. */
export function useLiveCulture(lang: Locale): readonly CultureArticle[] | null {
  const state = useResource(cultureResources[lang]);
  return state.status === 'ready' ? state.data : null;
}
