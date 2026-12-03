import { useEffect, useRef } from 'preact/hooks';
import { t } from '../../shared/i18n/i18n';
import { Icon } from '../../shared/ui/Icon';
import { CountUp } from '../../shared/ui/motion/CountUp';
import { animateEl } from '../../shared/ui/motion/motion';
import type { GhatFixture } from '../../shared/data/fixtures';
import { RiverWave } from '../../shared/ui/motion/RiverWave';

/**
 * Illustrated Godavari photo banner for the Ghats screen. Reuses the existing `group-hero` and
 * `rwave` classes (no new CSS), locally bundled CC0 river photos (web/public/ghats/CREDITS.txt),
 * zero external URLs and zero inline styles.
 */
export function GhatsHero({ ghats }: { readonly ghats: readonly GhatFixture[] }) {
  const rootRef = useRef<HTMLElement>(null);
  const east = ghats.filter((ghat) => ghat.district === 'east').length;
  const west = ghats.filter((ghat) => ghat.district === 'west').length;
  const telangana = ghats.filter((ghat) => ghat.district === 'telangana').length;

  // Hero rises in, stat pills pop in one after another (WAAPI, no inline styles, reduced-motion safe).
  useEffect(() => {
    const root = rootRef.current;
    if (root === null) return;
    animateEl(
      root,
      [
        { opacity: 0, transform: 'translate3d(0, 16px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { duration: 460, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    );
    root.querySelectorAll('.group-hero__pill').forEach((pill, index) => {
      animateEl(
        pill,
        [
          { opacity: 0, transform: 'scale(0.85)' },
          { opacity: 1, transform: 'scale(1)' },
        ],
        {
          duration: 300,
          delay: 220 + index * 90,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'backwards',
        },
      );
    });
  }, []);

  return (
    <section ref={rootRef} class="group-hero" aria-label={t('ghats.hero.title')}>
      <img
        class="group-hero__bg"
        src="/ghats/godavari-1.jpg"
        alt="Godavari river"
        aria-hidden="true"
        decoding="async"
      />
      <div class="group-hero__shade" aria-hidden="true" />
      <div class="group-hero__content">
        <div class="group-hero__copy">
          <p class="group-hero__eyebrow">
            <Icon name="ghats" size={15} />
            <span>{t('ghats.hero.badge')}</span>
          </p>
          <h2 class="group-hero__title">{t('ghats.hero.title')}</h2>
          <p class="group-hero__sub">{t('ghats.hero.sub')}</p>
          <div class="group-hero__stats">
            <span class="group-hero__pill">
              <CountUp value={ghats.length} /> {t('ghats.hero.statTotal')}
            </span>
            <span class="group-hero__pill">
              {t('ghats.hero.statEast')} <CountUp value={east} />
            </span>
            <span class="group-hero__pill">
              {t('ghats.hero.statWest')} <CountUp value={west} />
            </span>
            <span class="group-hero__pill">
              {t('ghats.hero.statTelangana')} <CountUp value={telangana} />
            </span>
          </div>
        </div>
        <RiverWave level="moderate" />
      </div>
    </section>
  );
}
