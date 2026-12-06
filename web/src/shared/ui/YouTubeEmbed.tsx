import { useSignal } from '@preact/signals';
import { t } from '../i18n/i18n';

const VIDEO_ID = /^[A-Za-z0-9_-]{6,20}$/;

/**
 * Click-to-load YouTube player (no iframe until the user taps).
 * Shows a one-line notice before contacting youtube-nocookie.com from the browser.
 */
export function YouTubeEmbed({
  videoId,
  title,
  channelTitle,
  publishedAt,
}: {
  readonly videoId: string;
  readonly title: string;
  readonly channelTitle: string;
  readonly publishedAt: string;
}) {
  const loaded = useSignal(false);
  if (!VIDEO_ID.test(videoId)) return null;

  return (
    <article class="card">
      <h3 class="card__title">{title}</h3>
      <p class="card__meta">
        {channelTitle} · {publishedAt.slice(0, 10)}
      </p>
      {loaded.value ? (
        <iframe
          title={title}
          src={'https://www.youtube-nocookie.com/embed/' + videoId}
          loading="lazy"
          allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          class="yt-embed"
        />
      ) : (
        <div>
          <p class="note">{t('youtube.notice')}</p>
          <button
            type="button"
            class="button button--secondary"
            onClick={() => {
              loaded.value = true;
            }}
          >
            {t('youtube.load')}
          </button>
        </div>
      )}
    </article>
  );
}
