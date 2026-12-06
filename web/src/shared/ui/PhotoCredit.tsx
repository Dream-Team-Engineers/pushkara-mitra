import type { CultureImage } from '../data/culture';
import { t } from '../i18n/i18n';

/**
 * Same-origin proxied Wikimedia Commons image with visible artist & CC licence attribution.
 * Never loads remote image URLs from third-party hosts in the browser (CSP img-src 'self').
 */
export function PhotoCredit({ image }: { readonly image: CultureImage }) {
  return (
    <figure class="ghat-card__more">
      <img
        class="rich-media__img"
        src={image.src}
        alt={image.alt}
        loading="lazy"
        decoding="async"
      />
      <figcaption class="card__meta">
        <a href={image.commonsUrl} target="_blank" rel="noopener noreferrer">
          {t('media.credit', { artist: image.artist, license: image.license })}
        </a>
      </figcaption>
    </figure>
  );
}
