import { publicError } from '../http/errors';
import { parseStrictQuery } from '../http/query';

/**
 * GET /api/public/media?file=<CommonsFileName>&w=320|640
 *
 * Server-side Wikimedia Commons thumbnail proxy & licence gate:
 * - Keeps the page CSP strict (`img-src 'self' data:`): browsers never contact Wikimedia directly,
 *   so zero pilgrim IP addresses or referrers leave pushkaramitra.app.
 * - Verifies each file's per-file licence via Commons `imageinfo` + `extmetadata` and refuses any
 *   image outside the commercial-safe allow-list (CC0, PD, Public domain, CC BY, CC BY-SA).
 * - Only fetches from verified Wikimedia image hosts (`upload.wikimedia.org`, `thumb.wikimedia.org`).
 */
export const PUBLIC_MEDIA_PATH = '/api/public/media';

const COMMONS_API = 'https://commons.wikimedia.org/w/api.php';
const USER_AGENT = 'PushkaraMitra/1.0 (https://pushkaramitra.app)';
const FETCH_TIMEOUT_MS = 7000;
const MAX_META_BYTES = 80_000;
const MAX_IMAGE_BYTES = 1_500_000;
const CACHE_SECONDS = 7 * 24 * 60 * 60;

const ALLOWED_WIDTHS = new Set(['320', '640']);
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_LICENCE = /^(?:CC0|Public domain|PD|CC[- ]BY(?:-SA)?\s*[0-9.]*)(?:\s|$)/i;
const SAFE_FILE = /^[\p{L}\p{N}\p{M}_.,()' -]{3,180}\.(?:jpg|jpeg|png|webp)$/iu;
const ALLOWED_IMG_HOSTS = new Set(['upload.wikimedia.org', 'thumb.wikimedia.org']);

export interface CommonsImageMeta {
  readonly file: string;
  readonly thumbUrl: string;
  readonly mime: string;
  readonly artist: string;
  readonly license: string;
  readonly licenseUrl: string | null;
  readonly commonsUrl: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** Strips HTML markup from Wikimedia extmetadata fields such as `Artist`. */
export function stripHtml(raw: unknown, max = 140): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export function isValidCommonsFile(file: string | undefined): file is string {
  if (file === undefined) return false;
  const trimmed = file.trim();
  if (trimmed.includes('..') || trimmed.includes('/') || trimmed.includes('\\')) return false;
  return SAFE_FILE.test(trimmed);
}

/** Extracts a Commons `File:` name from a Wikimedia thumbnail or original image URL. */
export function commonsFileFromUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string') return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' || !ALLOWED_IMG_HOSTS.has(parsed.hostname)) return null;
  const parts = parsed.pathname.split('/').filter(Boolean);
  // Thumbnails look like /wikipedia/commons/thumb/a/ab/Name.jpg/330px-Name.jpg
  // Originals look like /wikipedia/commons/a/ab/Name.jpg
  const thumbIdx = parts.indexOf('thumb');
  const candidate =
    thumbIdx !== -1 && parts.length > thumbIdx + 3 ? parts[thumbIdx + 3] : parts[parts.length - 1];
  if (candidate === undefined) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(candidate).replaceAll('_', ' ');
  } catch {
    return null;
  }
  return isValidCommonsFile(decoded) ? decoded : null;
}

function isAllowedWikiHost(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && ALLOWED_IMG_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

function isHttpsUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string') return false;
  try {
    return new URL(rawUrl).protocol === 'https:';
  } catch {
    return false;
  }
}

/** Parses one Commons `imageinfo` API response and validates its CC/PD licence. */
export function parseCommonsImageInfo(
  body: unknown,
  requestedFile: string,
): CommonsImageMeta | null {
  if (!isRecord(body) || !isRecord(body['query'])) return null;
  const pages = body['query']['pages'];
  if (!Array.isArray(pages) || pages.length === 0) return null;
  const page: unknown = pages[0];
  if (!isRecord(page) || !Array.isArray(page['imageinfo']) || page['imageinfo'].length === 0) {
    return null;
  }
  const info: unknown = page['imageinfo'][0];
  if (!isRecord(info)) return null;
  const thumbUrl: unknown = info['thumburl'] ?? info['url'];
  const mime = typeof info['mime'] === 'string' ? info['mime'].toLowerCase() : '';
  if (!isAllowedWikiHost(thumbUrl) || !ALLOWED_MIME.has(mime)) return null;

  const meta = isRecord(info['extmetadata']) ? info['extmetadata'] : {};
  const licenseRaw = isRecord(meta['LicenseShortName']) ? meta['LicenseShortName']['value'] : '';
  const license = stripHtml(licenseRaw, 60);
  if (license === '' || !ALLOWED_LICENCE.test(license)) return null;

  const artistRaw = isRecord(meta['Artist']) ? meta['Artist']['value'] : '';
  const artist = stripHtml(artistRaw, 100) || 'Wikimedia Commons contributor';
  const licUrlRaw = isRecord(meta['LicenseUrl']) ? meta['LicenseUrl']['value'] : '';
  const licenseUrl = isHttpsUrl(licUrlRaw) ? licUrlRaw : null;
  const descRaw = info['descriptionurl'];
  const commonsUrl = isHttpsUrl(descRaw)
    ? descRaw
    : `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(requestedFile.replaceAll(' ', '_'))}`;

  return {
    file: requestedFile,
    thumbUrl,
    mime,
    artist,
    license,
    licenseUrl,
    commonsUrl,
  };
}

export type MediaFetcher = (url: string, init: RequestInit) => Promise<Response>;

export function mediaProxyPath(file: string, width: 320 | 640 = 640): string {
  return `${PUBLIC_MEDIA_PATH}?file=${encodeURIComponent(file)}&w=${String(width)}`;
}

export async function fetchCommonsMeta(
  file: string,
  width: 320 | 640,
  fetcher: MediaFetcher = (input, init) => fetch(input, init),
): Promise<CommonsImageMeta | null> {
  const title = `File:${file.replaceAll(' ', '_')}`;
  const queryUrl =
    `${COMMONS_API}?action=query&format=json&formatversion=2` +
    `&titles=${encodeURIComponent(title)}` +
    `&prop=imageinfo&iiprop=url|extmetadata|mime&iiurlwidth=${String(width)}`;
  const res = await fetcher(queryUrl, {
    headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    cf: { cacheTtl: CACHE_SECONDS, cacheEverything: true },
  });
  if (!res.ok) return null;
  const text = (await res.text()).slice(0, MAX_META_BYTES);
  return parseCommonsImageInfo(JSON.parse(text), file);
}

/** Serves a verified CC-licensed Wikimedia Commons thumbnail from same-origin with immutable caching. */
export async function handlePublicMedia(
  url: URL,
  fetcher: MediaFetcher = (input, init) => fetch(input, init),
): Promise<Response> {
  const query = parseStrictQuery(url, ['file', 'w']);
  if (query === null) return publicError('INVALID_QUERY', 400);
  const rawFile = query.get('file');
  const rawWidth = query.get('w') ?? '640';
  if (!isValidCommonsFile(rawFile) || !ALLOWED_WIDTHS.has(rawWidth)) {
    return publicError('INVALID_QUERY', 400);
  }
  const file = rawFile.trim();
  const width: 320 | 640 = rawWidth === '320' ? 320 : 640;

  let meta: CommonsImageMeta | null;
  try {
    meta = await fetchCommonsMeta(file, width, fetcher);
  } catch {
    return publicError('CONTENT_UNAVAILABLE', 404);
  }
  if (meta === null) return publicError('CONTENT_UNAVAILABLE', 404);

  let upstream: Response;
  try {
    upstream = await fetcher(meta.thumbUrl, {
      headers: { Accept: 'image/*', 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      cf: { cacheTtl: CACHE_SECONDS, cacheEverything: true },
    });
  } catch {
    return publicError('CONTENT_UNAVAILABLE', 404);
  }
  if (!upstream.ok) return publicError('CONTENT_UNAVAILABLE', 404);
  const contentType =
    (upstream.headers.get('Content-Type') ?? meta.mime).split(';')[0]?.trim() ?? '';
  if (!ALLOWED_MIME.has(contentType)) return publicError('CONTENT_UNAVAILABLE', 404);

  const bytes = await upstream.arrayBuffer();
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) {
    return publicError('CONTENT_UNAVAILABLE', 404);
  }

  return new Response(bytes, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': `public, max-age=${String(CACHE_SECONDS)}, immutable`,
      'Cross-Origin-Resource-Policy': 'same-origin',
    },
  });
}
