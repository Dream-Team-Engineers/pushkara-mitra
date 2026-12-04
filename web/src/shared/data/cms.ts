import { useEffect } from 'preact/hooks';
import { createResource } from './resource';
import { useResource } from './useResource';

const MINUTE = 60_000;
const REQUEST_TIMEOUT_MS = 8000;

export interface CmsNoticeItem {
  readonly id: string;
  readonly title: { readonly en: string; readonly te: string; readonly hi: string };
  readonly body: { readonly en: string; readonly te: string; readonly hi: string };
  readonly isMachine: { readonly te: boolean; readonly hi: boolean };
  readonly severity: 'info' | 'advisory' | 'severe' | 'extreme';
  readonly topic: string;
  readonly source: string;
  readonly verifiedOn: string;
}

export interface CmsTimetableItem {
  readonly id: string;
  readonly mode: 'train' | 'bus' | 'flight';
  readonly service_no: string;
  readonly name_en: string;
  readonly name_te: string | null;
  readonly name_hi: string | null;
  readonly origin: string;
  readonly destination: string;
  readonly departs: string;
  readonly arrives: string;
  readonly frequency: string | null;
  readonly verified_on: string;
  readonly source: string;
}

export interface CmsDarshanItem {
  readonly id: string;
  readonly temple_or_ghat: string;
  readonly slot_name_en: string;
  readonly slot_name_te: string | null;
  readonly slot_name_hi: string | null;
  readonly start_time: string;
  readonly end_time: string;
  readonly days: string;
  readonly notes_en: string | null;
  readonly notes_te: string | null;
  readonly notes_hi: string | null;
  readonly verified_on: string;
  readonly source: string;
}

export interface YouTubeVideoItem {
  readonly id: string;
  readonly title: string;
  readonly published_at: string;
  readonly channel_title: string;
  readonly fetched_at: string;
}

async function fetchJsonItems<T>(
  path: string,
  request: typeof fetch = (input, init) => fetch(input, init),
): Promise<readonly T[] | null> {
  const response = await request(path, {
    method: 'GET',
    credentials: 'omit',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`CMS fetch failed: ${String(response.status)}`);
  const body: unknown = await response.json();
  const items = (body as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) throw new Error('CMS response items invalid');
  return items as readonly T[];
}

export const cmsNoticesResource = createResource(
  () => fetchJsonItems<CmsNoticeItem>('/api/public/cms/notices'),
  5 * MINUTE,
);

export const cmsTimetablesResource = createResource(
  () => fetchJsonItems<CmsTimetableItem>('/api/public/cms/timetables'),
  15 * MINUTE,
);

export const cmsDarshanResource = createResource(
  () => fetchJsonItems<CmsDarshanItem>('/api/public/cms/darshan'),
  15 * MINUTE,
);

export const youtubeVideosResource = createResource(
  () => fetchJsonItems<YouTubeVideoItem>('/api/public/videos'),
  30 * MINUTE,
);

export function useCmsNotices(): readonly CmsNoticeItem[] | null {
  const state = useResource(cmsNoticesResource);
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void cmsNoticesResource.refresh();
    }, 5 * MINUTE);
    return () => {
      clearInterval(timer);
    };
  }, []);
  return state.status === 'ready' ? state.data : null;
}

export function useYouTubeVideos(): readonly YouTubeVideoItem[] | null {
  const state = useResource(youtubeVideosResource);
  return state.status === 'ready' ? state.data : null;
}
