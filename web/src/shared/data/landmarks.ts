import type { Locale } from '../i18n/i18n';
import { isCultureImage, type CultureImage } from './culture';
import { createResource, type Resource } from './resource';
import { useResource } from './useResource';

/**
 * Client for GET /api/public/landmarks?lang=en|te|hi: image-backed place cards for Godavari
 * Pushkaralu landmarks, ghats, bridges and temples (Wikipedia CC BY-SA 4.0 + Wikimedia Commons
 * proxied via same-origin /api/public/media). Returns null on 404 when FLAG_CULTURE is off.
 */
export type LandmarkCategory = 'temple' | 'heritage' | 'ghat' | 'town';

export interface LandmarkCard {
  readonly id: string;
  readonly category: LandmarkCategory;
  readonly lang: Locale;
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

const LANDMARKS_PATH = '/api/public/landmarks';
const REQUEST_TIMEOUT_MS = 8000;
const HOUR = 60 * 60_000;
const CATEGORIES = new Set<string>(['temple', 'heritage', 'ghat', 'town']);

function isHttps(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

export function isLandmarkCard(value: unknown): value is LandmarkCard {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r['id'] === 'string' &&
    r['id'] !== '' &&
    typeof r['category'] === 'string' &&
    CATEGORIES.has(r['category']) &&
    (r['lang'] === 'en' || r['lang'] === 'te' || r['lang'] === 'hi') &&
    typeof r['langFallback'] === 'boolean' &&
    typeof r['title'] === 'string' &&
    r['title'] !== '' &&
    (r['description'] === null || typeof r['description'] === 'string') &&
    typeof r['extract'] === 'string' &&
    r['extract'] !== '' &&
    typeof r['lat'] === 'number' &&
    Number.isFinite(r['lat']) &&
    typeof r['lng'] === 'number' &&
    Number.isFinite(r['lng']) &&
    typeof r['distanceKm'] === 'number' &&
    Number.isFinite(r['distanceKm']) &&
    typeof r['source'] === 'string' &&
    typeof r['url'] === 'string' &&
    isHttps(r['url']) &&
    (r['image'] === null || isCultureImage(r['image']))
  );
}

export async function fetchLandmarks(
  lang: Locale,
  request: typeof fetch = (input, init) => fetch(input, init),
): Promise<readonly LandmarkCard[] | null> {
  const response = await request(`${LANDMARKS_PATH}?lang=${lang}`, {
    method: 'GET',
    credentials: 'omit',
    cache: 'no-cache',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (response.status === 404) return null;
  if (response.status !== 200) throw new Error(`Landmarks failed: ${String(response.status)}`);
  const body: unknown = await response.json();
  const items = (body as { items?: unknown } | null)?.items;
  if (!Array.isArray(items) || !items.every(isLandmarkCard)) {
    throw new Error('Landmarks do not match their contract');
  }
  return items;
}

export const landmarkResources: Readonly<Record<Locale, Resource<readonly LandmarkCard[] | null>>> =
  {
    en: createResource(() => fetchLandmarks('en'), 12 * HOUR),
    te: createResource(() => fetchLandmarks('te'), 12 * HOUR),
    hi: createResource(() => fetchLandmarks('hi'), 12 * HOUR),
  };

export function useLiveLandmarks(lang: Locale): readonly LandmarkCard[] | null {
  const state = useResource(landmarkResources[lang]);
  return state.status === 'ready' ? state.data : null;
}
