import { hrefFor, type RouteId } from '../../app/router';
import { user } from '../../shared/auth/google';
import { useLiveAlerts } from '../../shared/data/alerts';
import { useLiveNews } from '../../shared/data/news';
import { countdown, EVENT, now } from '../../shared/data/time';
import { formatNumber, t, type MessageKey } from '../../shared/i18n/i18n';
import { AlertBanner } from '../../shared/ui/AlertBanner';
import { Icon, type IconName } from '../../shared/ui/Icon';

interface QuickCard {
  readonly id: RouteId;
  readonly icon: IconName;
  readonly tone: 'teal' | 'blue' | 'saffron' | 'red';
  readonly title: MessageKey;
  readonly subtitle: MessageKey;
}

/** The nine agreed modules (Me is the account tab in the bottom bar), in the order of the decided prototype (ADR 0011, F1). */
export const QUICK_CARDS: readonly QuickCard[] = [
  {
    id: 'group',
    icon: 'group',
    tone: 'blue',
    title: 'module.group.title',
    subtitle: 'module.group.subtitle',
  },
  {
    id: 'ghats',
    icon: 'ghats',
    tone: 'teal',
    title: 'module.ghats.title',
    subtitle: 'module.ghats.subtitle',
  },
  {
    id: 'map',
    icon: 'map',
    tone: 'blue',
    title: 'module.map.title',
    subtitle: 'module.map.subtitle',
  },
  {
    id: 'stay',
    icon: 'stay',
    tone: 'saffron',
    title: 'module.stay.title',
    subtitle: 'module.stay.subtitle',
  },
  {
    id: 'travel',
    icon: 'travel',
    tone: 'saffron',
    title: 'module.travel.title',
    subtitle: 'module.travel.subtitle',
  },
  {
    id: 'help',
    icon: 'help',
    tone: 'red',
    title: 'module.help.title',
    subtitle: 'module.help.subtitle',
  },
  {
    id: 'updates',
    icon: 'updates',
    tone: 'blue',
    title: 'module.updates.title',
    subtitle: 'module.updates.subtitle',
  },
  {
    id: 'conditions',
    icon: 'conditions',
    tone: 'teal',
    title: 'module.conditions.title',
    subtitle: 'module.conditions.subtitle',
  },
  {
    id: 'partners',
    icon: 'partners',
    tone: 'saffron',
    title: 'module.partners.title',
    subtitle: 'module.partners.subtitle',
  },
];

/** The six tiles of the design, in its order. */
const TILES: readonly { id: RouteId; icon: IconName; label: MessageKey }[] = [
  { id: 'ghats', icon: 'temple', label: 'module.ghats.title' },
  { id: 'group', icon: 'group', label: 'fg.nav.groups' },
  { id: 'pass', icon: 'pass', label: 'fg.nav.pass' },
  { id: 'travel', icon: 'car', label: 'module.travel.title' },
  { id: 'stay', icon: 'stay', label: 'module.stay.title' },
  { id: 'help', icon: 'phone', label: 'fg.home.emergency' },
];

function greeting(at: number): MessageKey {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(at),
  );
  if (hour < 12) return 'fg.greet.morning';
  return hour < 17 ? 'fg.greet.afternoon' : 'fg.greet.evening';
}

function Countdown() {
  const state = countdown(now.value);
  if (state.phase !== 'before') {
    return (
      <p class="fg-card fg-count">
        {state.phase === 'during' ? t('home.countdown.during') : t('home.countdown.after')}
      </p>
    );
  }
  const units = [
    { value: state.days, label: 'home.countdown.days' },
    { value: state.hours, label: 'home.countdown.hours' },
    { value: state.minutes, label: 'fg.home.mins' },
  ] as const;
  return (
    <ul class="fg-card fg-count" aria-label={t('home.countdown.title')}>
      {units.map((unit) => (
        <li key={unit.label}>
          <b>{formatNumber(unit.value)}</b>
          {t(unit.label)}
        </li>
      ))}
    </ul>
  );
}

/** Home, as drawn in the design. */
export default function HomeScreen() {
  const alerts = useLiveAlerts();
  const news = useLiveNews()?.[0];
  const name = user.value?.name.split(' ')[0] ?? '';
  const hello = t(greeting(now.value));
  return (
    <div class="fg-home">
      <div class="fg-home__head">
        <div>
          <h1 id="screen-title" tabIndex={-1}>
            {name === '' ? hello : `${hello}, ${name}`}
          </h1>
          <p class="fg-home__city">
            <Icon name="pin" size={14} />
            {t('home.city')}
          </p>
        </div>
        <a
          class="fg-icon-button fg-home__bell"
          href={hrefFor('alerts')}
          aria-label={t('fg.profile.notifications')}
        >
          <Icon name="bell" size={21} />
        </a>
      </div>
      <AlertBanner alerts={alerts} />
      <img
        class="fg-home__banner"
        src="/design/home-banner.webp"
        width={350}
        height={156}
        alt={t('fg.home.banner')}
      />
      <Countdown />
      {EVENT.datesConfirmed ? null : <p class="note">{t('home.countdown.pending')}</p>}
      <ul class="fg-tiles">
        {TILES.map((tile) => (
          <li key={tile.id}>
            <a class="fg-card" href={hrefFor(tile.id)}>
              <Icon name={tile.icon} size={30} />
              {t(tile.label)}
            </a>
          </li>
        ))}
      </ul>
      <div class="fg-section-head">
        <h2>{t('fg.home.updates')}</h2>
        <a href={hrefFor('updates')}>{t('fg.home.viewAll')} →</a>
      </div>
      <a class="fg-card fg-update" href={hrefFor(news === undefined ? 'ghats' : 'updates')}>
        <span class="fg-chip-icon">
          <Icon name="calendar" size={22} />
        </span>
        <span>
          <b>{news === undefined ? t('fg.home.updateFallback') : news.title}</b>
          <small>{news === undefined ? t('fg.home.updateFallbackSub') : news.source}</small>
        </span>
      </a>
      <p class="disclaimer">{t('app.disclaimer')}</p>
    </div>
  );
}
