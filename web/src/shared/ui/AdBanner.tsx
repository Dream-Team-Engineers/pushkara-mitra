import { current, type RouteState } from '../../app/router';
import { ADS } from '../data/fixtures-home';
import { SHOW_SAMPLES } from '../flags/flags';
import { t } from '../i18n/i18n';

/**
 * Sponsored banner at the top of pages (owner request 2026-11-29). One static, clearly labelled
 * line, in the same style as the Home sponsored strip, with no motion and no location. It never
 * appears on the SOS/Help screen. Like the strip it holds sample adverts only for now: real adverts
 * need counsel and a source (OQ-044), so production shows nothing.
 */
const NEVER_ON: readonly RouteState[] = ['help'];

/** A different advert on different screens, chosen from the route so the text never changes under a reader. */
function pick(route: RouteState): (typeof ADS)[number] | undefined {
  if (ADS.length === 0) return undefined;
  let sum = 0;
  for (let i = 0; i < route.length; i += 1) sum += route.charCodeAt(i);
  return ADS[sum % ADS.length];
}

export function AdBanner() {
  const route = current.value;
  if (!SHOW_SAMPLES || NEVER_ON.includes(route) || route === 'home') return null;
  const ad = pick(route);
  if (ad === undefined) return null;
  return (
    <aside class="marquee marquee--ad" aria-label={t('home.sponsored')}>
      <span class="marquee__badge">{t('home.sponsored')}</span>
      <p class="ad-banner__text">{ad.text}</p>
    </aside>
  );
}
