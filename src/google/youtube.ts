import { z } from 'zod';
import { envFlags } from '../flags';

/**
 * Optional YouTube Data API v3 playlistItems sync (default OFF: FLAG_YOUTUBE === 'enabled').
 * Uses `playlistItems` (1 unit/call) rather than `search` (100 units/call).
 * Stores only video id, title, publishedAt, channelTitle (no thumbnails or video files mirrored).
 * Enforces YouTube API Services 30-day cache refresh/deletion policy.
 */
const YOUTUBE_API_URL = 'https://www.googleapis.com/youtube/v3/playlistItems';
const FETCH_TIMEOUT_MS = 8000;
export const YOUTUBE_CACHE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export interface YouTubeEnv {
  readonly DB?: D1Database | undefined;
  readonly FLAG_YOUTUBE?: string | undefined;
  readonly YOUTUBE_API_KEY?: string | undefined;
  readonly OFFICIAL_PLAYLIST_ID?: string | undefined;
}

const playlistResponseSchema = z.object({
  items: z
    .array(
      z.object({
        contentDetails: z.object({
          videoId: z.string().regex(/^[A-Za-z0-9_-]{6,20}$/),
          videoPublishedAt: z.string().optional(),
        }),
        snippet: z.object({
          title: z.string().trim().min(1).max(200),
          publishedAt: z.string(),
          channelTitle: z.string().trim().min(1).max(120),
        }),
      }),
    )
    .default([]),
});

export interface YouTubeSyncResult {
  readonly status: 'skipped' | 'ok' | 'error';
  readonly videosStored: number;
  readonly prunedExpired: number;
  readonly detail?: string;
}

export async function purgeExpiredYouTubeVideos(
  db: D1Database,
  nowMs: number = Date.now(),
): Promise<number> {
  const cutoffIso = new Date(nowMs - YOUTUBE_CACHE_MAX_AGE_MS).toISOString();
  const res = await db
    .prepare('DELETE FROM youtube_video WHERE fetched_at < ?')
    .bind(cutoffIso)
    .run();
  return res.meta.changes;
}

export async function syncYouTubePlaylist(
  env: YouTubeEnv,
  fetcher: typeof fetch = fetch,
  nowMs: number = Date.now(),
): Promise<YouTubeSyncResult> {
  const db = env.DB;
  if (db === undefined || !envFlags(env).isEnabled('youtube')) {
    return { status: 'skipped', videosStored: 0, prunedExpired: 0 };
  }

  const prunedExpired = await purgeExpiredYouTubeVideos(db, nowMs);
  const nowIso = new Date(nowMs).toISOString();
  const key = env.YOUTUBE_API_KEY?.trim();
  const playlistId = env.OFFICIAL_PLAYLIST_ID?.trim();
  if (key === undefined || key === '' || playlistId === undefined || playlistId === '') {
    await db
      .prepare(
        'INSERT INTO fetch_log (source, status, rows_ok, rows_skipped, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .bind(
        'youtube:playlistItems',
        'error',
        0,
        0,
        'YOUTUBE_API_KEY or OFFICIAL_PLAYLIST_ID unset',
        nowIso,
      )
      .run();
    return {
      status: 'error',
      videosStored: 0,
      prunedExpired,
      detail: 'YOUTUBE_API_KEY or OFFICIAL_PLAYLIST_ID unset',
    };
  }

  try {
    const params = new URLSearchParams({
      part: 'snippet,contentDetails',
      playlistId,
      maxResults: '25',
      key,
    });
    const response = await fetcher(`${YOUTUBE_API_URL}?${params.toString()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`YouTube API returned ${String(response.status)}`);
    }
    const parsed = playlistResponseSchema.parse(await response.json());
    const statements: D1PreparedStatement[] = [db.prepare('DELETE FROM youtube_video')];
    for (const item of parsed.items) {
      const publishedAt = item.contentDetails.videoPublishedAt ?? item.snippet.publishedAt;
      statements.push(
        db
          .prepare(
            `INSERT INTO youtube_video (id, title, published_at, channel_title, fetched_at)
             VALUES (?, ?, ?, ?, ?)`,
          )
          .bind(
            item.contentDetails.videoId,
            item.snippet.title,
            publishedAt,
            item.snippet.channelTitle,
            nowIso,
          ),
      );
    }
    statements.push(
      db
        .prepare(
          'INSERT INTO fetch_log (source, status, rows_ok, rows_skipped, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .bind('youtube:playlistItems', 'ok', parsed.items.length, 0, null, nowIso),
    );
    await db.batch(statements);
    return { status: 'ok', videosStored: parsed.items.length, prunedExpired };
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 200) : 'YouTube fetch failed';
    await db
      .prepare(
        'INSERT INTO fetch_log (source, status, rows_ok, rows_skipped, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .bind('youtube:playlistItems', 'error', 0, 0, msg, nowIso)
      .run();
    return { status: 'error', videosStored: 0, prunedExpired, detail: msg };
  }
}
