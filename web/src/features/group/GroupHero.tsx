import { FLAGS } from '../../shared/flags/flags';
import { t, type MessageKey } from '../../shared/i18n/i18n';
import { Icon, type IconName } from '../../shared/ui/Icon';
import { CountUp } from '../../shared/ui/motion/CountUp';
import { RevealList } from '../../shared/ui/motion/RevealList';

/**
 * Illustrated Godavari photography & reunion-radar header for My Group.
 * Uses only locally bundled CC0 / Public Domain river photos (`/ghats/godavari-*.jpg`, see
 * `web/public/ghats/CREDITS.txt`), zero external URLs and zero inline styles.
 */
interface StepCard {
  readonly id: string;
  readonly photo: string;
  readonly icon: IconName;
  readonly title: MessageKey;
  readonly note: MessageKey;
}

const STEPS: readonly StepCard[] = [
  {
    id: 'code',
    photo: '/ghats/godavari-3.jpg',
    icon: 'share',
    title: 'group.hero.stepOne.title',
    note: 'group.hero.stepOne.note',
  },
  {
    id: 'radar',
    photo: '/ghats/godavari-1.jpg',
    icon: 'shield',
    title: 'group.hero.stepTwo.title',
    note: 'group.hero.stepTwo.note',
  },
  {
    id: 'reunite',
    photo: '/ghats/godavari-4.jpg',
    icon: 'map',
    title: 'group.hero.stepThree.title',
    note: 'group.hero.stepThree.note',
  },
];

/** Steps two and three while live location is off: nothing may promise a live map. */
const STEPS_NO_LIVE: readonly StepCard[] = [
  ...STEPS.slice(0, 1),
  {
    id: 'join',
    photo: '/ghats/godavari-1.jpg',
    icon: 'shield',
    title: 'group.hero.join.title',
    note: 'group.hero.join.note',
  },
  {
    id: 'list',
    photo: '/ghats/godavari-4.jpg',
    icon: 'group',
    title: 'group.hero.list.title',
    note: 'group.hero.list.note',
  },
];

/** Decorative animated reunion radar showing three family dots around the river pin. */
function ReunionRadar() {
  return (
    <svg class="group-radar" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
      <circle class="group-radar__ring group-radar__ring--1" cx="60" cy="60" r="22" />
      <circle class="group-radar__ring group-radar__ring--2" cx="60" cy="60" r="38" />
      <circle class="group-radar__ring group-radar__ring--3" cx="60" cy="60" r="52" />
      <circle cx="60" cy="60" r="10" fill="#7f5200" stroke="#ffffff" stroke-width="2.5" />
      <circle cx="60" cy="60" r="3.5" fill="#ffffff" />
      <g class="group-radar__dot group-radar__dot--a">
        <circle cx="90" cy="36" r="8" fill="#d9822b" stroke="#ffffff" stroke-width="2" />
      </g>
      <g class="group-radar__dot group-radar__dot--b">
        <circle cx="28" cy="74" r="7.5" fill="#7f5200" stroke="#ffffff" stroke-width="2" />
      </g>
      <g class="group-radar__dot group-radar__dot--c">
        <circle cx="82" cy="92" r="7" fill="#c76f00" stroke="#ffffff" stroke-width="2" />
      </g>
    </svg>
  );
}

export function GroupHero({
  title,
  subtitle,
  memberCount,
  onlineCount,
  compact = false,
}: {
  readonly title?: string;
  readonly subtitle?: string;
  readonly memberCount?: number;
  readonly onlineCount?: number;
  readonly compact?: boolean;
}) {
  return (
    <section
      class={compact ? 'group-hero group-hero--compact' : 'group-hero'}
      aria-label={title ?? t('group.hero.title')}
    >
      <img
        class="group-hero__bg"
        src="/ghats/godavari-3.jpg"
        alt="Godavari river"
        aria-hidden="true"
        decoding="async"
      />
      <div class="group-hero__shade" aria-hidden="true" />
      <div class="group-hero__content">
        <div class="group-hero__copy">
          <p class="group-hero__eyebrow">
            <Icon name="group" size={15} />
            <span>{t('group.hero.badge')}</span>
          </p>
          <h2 class="group-hero__title">{title ?? t('group.hero.title')}</h2>
          <p class="group-hero__sub">
            {subtitle ?? t(FLAGS.geolocation ? 'group.hero.sub' : 'group.hero.subNoLive')}
          </p>
          <div class="group-hero__stats">
            <span class="group-hero__avatars" aria-hidden="true">
              <span class="member-row__avatar tone-0">A</span>
              <span class="member-row__avatar tone-2">L</span>
              <span class="member-row__avatar tone-4">R</span>
            </span>
            {memberCount === undefined ? (
              <span class="group-hero__pill">{t('group.hero.capacity')}</span>
            ) : (
              <span class="group-hero__pill">
                <CountUp value={memberCount} /> / 10
                {onlineCount === undefined ? null : (
                  <>
                    {' · '}
                    <CountUp value={onlineCount} /> {t('group.hero.onlineWord')}
                  </>
                )}
              </span>
            )}
          </div>
        </div>
        <ReunionRadar />
      </div>
    </section>
  );
}

/** Three visual Godavari photo cards explaining how family groups work safely. */
export function GroupStoryGrid() {
  return (
    <section class="section" aria-labelledby="group-guide-title">
      <h2 id="group-guide-title" class="section__title">
        {t('group.hero.howTitle')}
      </h2>
      <RevealList class="group-steps">
        {(FLAGS.geolocation ? STEPS : STEPS_NO_LIVE).map((step) => (
          <li key={step.id} class="card group-step">
            <div class="group-step__media">
              <img
                class="group-step__img"
                src={step.photo}
                alt="Godavari river"
                aria-hidden="true"
                loading="lazy"
                decoding="async"
              />
              <span class="group-step__icon" aria-hidden="true">
                <Icon name={step.icon} size={18} />
              </span>
            </div>
            <div class="group-step__body">
              <h3 class="card__title">{t(step.title)}</h3>
              <p class="card__meta">{t(step.note)}</p>
            </div>
          </li>
        ))}
      </RevealList>
    </section>
  );
}
