import { useRef, useState } from 'preact/hooks';
import { hrefFor } from '../../app/router';
import { isEnabled } from '../../shared/flags/flags';
import { t, type MessageKey } from '../../shared/i18n/i18n';
import { Icon } from '../../shared/ui/Icon';

interface Slide {
  readonly art: string;
  readonly title: MessageKey;
  readonly body: MessageKey;
  /** Words drawn over the picture, so they follow the chosen language. */
  readonly labels: readonly (readonly [place: string, key: MessageKey])[];
}

const SLIDES: readonly [Slide, ...Slide[]] = [
  {
    art: '/design/onboarding-1.webp',
    title: 'fg.onb.title',
    body: 'fg.onb.body',
    labels: [],
  },
  {
    art: '/design/onboarding-3.webp',
    title: 'fg.onb.safeTitle',
    body: 'fg.onb.safeBody',
    labels: [
      ['alerts', 'fg.onb.alertsLabel'],
      ['weather', 'fg.onb.weatherLabel'],
      ['river', 'fg.onb.riverLabel'],
    ],
  },
  {
    art: '/design/onboarding-4.webp',
    title: 'fg.onb.gatherTitle',
    body: 'fg.onb.gatherBody',
    labels: [],
  },
];

/** A shorter drag is a tap or a scroll, not a swipe. */
const SWIPE_PX = 48;

/** The three introduction slides of the design: Next or swipe to move on, Skip to leave. */
export default function OnboardingScreen() {
  // Where sign-in is switched on, the introduction leads to it; otherwise straight to Home.
  const afterIntro = isEnabled('googleSignIn') ? 'login' : 'home';
  const [index, setIndex] = useState(0);
  const start = useRef<number | null>(null);
  const slide = SLIDES[index] ?? SLIDES[0];
  const last = index === SLIDES.length - 1;
  const go = (step: number) => {
    setIndex((now) => Math.min(Math.max(now + step, 0), SLIDES.length - 1));
  };

  return (
    <div
      class="fg-onb"
      onTouchStart={(event) => {
        start.current = event.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(event) => {
        const from = start.current;
        const to = event.changedTouches[0]?.clientX;
        start.current = null;
        if (from === null || to === undefined || Math.abs(to - from) < SWIPE_PX) return;
        go(to < from ? 1 : -1);
      }}
    >
      <div class="fg-onb__art">
        <img src={slide.art} width={364} height={436} alt="" aria-hidden="true" />
        {slide.labels.map(([place, key]) => (
          <span key={place} class={`fg-onb__label fg-onb__label--${place}`}>
            {t(key)}
          </span>
        ))}
      </div>
      <div class="fg-onb__body">
        <div class="fg-onb__text" aria-live="polite">
          <h1 id="screen-title" tabIndex={-1}>
            {t(slide.title)}
          </h1>
          <p>{t(slide.body)}</p>
        </div>
        <div class="fg-onb__dots" aria-hidden="true">
          {SLIDES.map((item, at) => (
            <span key={item.art} class={at === index ? 'is-on' : undefined} />
          ))}
        </div>
        <div class="fg-onb__row">
          <a class="fg-onb__skip" href={hrefFor(afterIntro)}>
            {t('fg.skip')}
          </a>
          {last ? (
            <a class="fg-onb__next" href={hrefFor(afterIntro)} aria-label={t('fg.next')}>
              <Icon name="next" size={26} />
            </a>
          ) : (
            <button
              type="button"
              class="fg-onb__next"
              aria-label={t('fg.next')}
              onClick={() => {
                go(1);
              }}
            >
              <Icon name="next" size={26} />
            </button>
          )}
        </div>
      </div>
      <img class="fg-onb__lotus" src="/design/onboarding-lotus.svg" alt="" aria-hidden="true" />
    </div>
  );
}
