import { useSignal } from '@preact/signals';
import { hrefFor, type RouteId } from '../../app/router';
import { user } from '../../shared/auth/google';
import { useLiveAlerts } from '../../shared/data/alerts';
import { useLiveNews, type NewsItem } from '../../shared/data/news';
import { indiaDay, nextDay, onDay, PROGRAMME, startOf } from '../../shared/data/programme';
import {
  useLiveWeather,
  WEATHER_CREDIT_URL,
  type WeatherCondition,
} from '../../shared/data/weather';
import { SHOW_SAMPLES, UPDATES_TAB } from '../../shared/flags/flags';
import { ADS, HEADLINES } from '../../shared/data/fixtures-home';
import { countdown, EVENT, now } from '../../shared/data/time';
import { computePanchang, to12Hour } from '../../shared/panchang/panchang';
import { formatClock, formatNumber, locale, t, type MessageKey } from '../../shared/i18n/i18n';
import { AlertBanner } from '../../shared/ui/AlertBanner';
import { Icon, type IconName } from '../../shared/ui/Icon';
import { Marquee } from '../../shared/ui/Marquee';
import { PanchangPopup } from '../../shared/ui/PanchangStrip';
import { WeatherPopup } from '../weather/WeatherCard';
import { SearchSheet } from './SearchSheet';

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
    id: 'partner',
    icon: 'group',
    tone: 'teal',
    title: 'module.partner.title',
    subtitle: 'module.partner.subtitle',
  },
  {
    id: 'partners',
    icon: 'partners',
    tone: 'saffron',
    title: 'module.partners.title',
    subtitle: 'module.partners.subtitle',
  },
];

const ART = '/design/home';

export interface HomeTile {
  readonly id: RouteId;
  readonly art: string;
  readonly label: MessageKey;
}

/** The tiles of the owner's Home drawing, in its order, then the four it leaves out. */
export const TILES: readonly HomeTile[] = [
  { id: 'ghats', art: 'ghats', label: 'module.ghats.title' },
  { id: 'group', art: 'groups', label: 'fg.nav.groups' },
  { id: 'travel', art: 'travel', label: 'module.travel.title' },
  { id: 'stay', art: 'stay', label: 'module.stay.title' },
  { id: 'help', art: 'emergency', label: 'fg.home.emergency' },
  { id: 'updates', art: 'culture', label: 'module.updates.title' },
  { id: 'partner', art: 'partner', label: 'module.partner.title' },
  { id: 'advertise', art: 'advertise', label: 'more.advertise' },
  { id: 'partners', art: 'volunteers', label: 'module.partners.title' },
];

/** The tiles to draw: the Updates tile is dropped when the Updates tab is off (owner, 2026-12-14). */
export function visibleTiles(
  tiles: readonly HomeTile[] = TILES,
  updatesOn: boolean = UPDATES_TAB,
): readonly HomeTile[] {
  return updatesOn ? tiles : tiles.filter((tile) => tile.id !== 'updates');
}

const CONDITION_TEXT: Readonly<Record<WeatherCondition, MessageKey>> = {
  clear: 'weather.cond.clear',
  partly: 'weather.cond.partly',
  cloudy: 'weather.cond.cloudy',
  rain: 'weather.cond.rain',
  thunder: 'weather.cond.thunder',
  fog: 'weather.cond.fog',
};

/** Live headlines when the service has them; otherwise the labelled samples (not in production). */
function headlineItems(live: ReturnType<typeof useLiveNews>) {
  if (live !== null && live.length > 0) {
    return live.map((item) => ({
      id: item.id,
      text: `${item.title} · ${item.source}`,
      href: item.url,
    }));
  }
  return SHOW_SAMPLES ? HEADLINES : [];
}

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
    { value: state.minutes, label: 'home.countdown.minutes' },
    { value: state.seconds, label: 'home.countdown.seconds' },
  ] as const;
  return (
    <ul class="fg-card fg-count" aria-label={t('home.countdown.title')}>
      {units.map((unit) => (
        <li key={unit.label}>
          <b>{formatNumber(unit.value).padStart(2, formatNumber(0))}</b>
          {t(unit.label)}
        </li>
      ))}
    </ul>
  );
}

const dayInIndia = (at: number): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(at);

/** "Updated today", or the day the story was published. */
function newsWhen(item: NewsItem): string {
  const at = Date.parse(item.publishedAt);
  if (dayInIndia(at) === dayInIndia(now.value)) return t('fg.home.updatedToday');
  return new Intl.DateTimeFormat(`${locale.value}-IN`, {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
  }).format(at);
}

function AroundYou({ weather }: { readonly weather: ReturnType<typeof useLiveWeather> }) {
  const sky = computePanchang(now.value, locale.value);
  const panchang = useSignal(false);
  const forecast = useSignal(false);
  return (
    <section class="fg-around" aria-labelledby="around-title">
      <h2 id="around-title">{t('fg.home.around')}</h2>
      <div class="fg-around__cards">
        <button
          type="button"
          class="fg-card fg-around__weather"
          aria-haspopup="dialog"
          onClick={() => {
            forecast.value = true;
          }}
        >
          <img src={`${ART}/weather.svg`} width={144} height={144} alt="" />
          <span>
            <b>{t('fg.home.weather')}</b>
            <strong>{weather === null ? '—' : `${formatNumber(weather.tempC)}°C`}</strong>
            <small>
              {weather === null
                ? t('fg.home.noWeather')
                : weather.condition === null
                  ? t('home.city')
                  : t(CONDITION_TEXT[weather.condition])}
            </small>
          </span>
        </button>
        <button
          type="button"
          class="fg-card fg-around__panchang"
          aria-haspopup="dialog"
          onClick={() => {
            panchang.value = true;
          }}
        >
          <span class="fg-around__box">
            <img src={`${ART}/panchang.svg`} width={144} height={144} alt="" />
          </span>
          <span>
            <b>{t('fg.home.panchang')}</b>
            <small>{t('fg.home.sunrise', { time: to12Hour(sky.sunrise) })}</small>
            <small>{t('fg.home.sunset', { time: to12Hour(sky.sunset) })}</small>
          </span>
        </button>
      </div>
      {forecast.value ? (
        <WeatherPopup
          onClose={() => {
            forecast.value = false;
          }}
        />
      ) : null}
      {panchang.value ? (
        <PanchangPopup
          onClose={() => {
            panchang.value = false;
          }}
        />
      ) : null}
    </section>
  );
}

/** Home, as in the owner's drawing; what the drawing leaves out follows below it. */
export default function HomeScreen() {
  const alerts = useLiveAlerts();
  const live = useLiveNews();
  const news = live?.[0];
  // Festival Updates shows the events of the day; before the programme, the next day that has any.
  const today = indiaDay(now.value);
  const todays = onDay(PROGRAMME, today);
  const upcoming = todays.length > 0 ? null : nextDay(PROGRAMME, today);
  const shown = todays[0] ?? upcoming?.items[0];
  const weather = useLiveWeather();
  const headlines = headlineItems(live);
  const searching = useSignal(false);
  const name = user.value?.name.split(' ')[0] ?? '';
  const hello = t(greeting(now.value));
  const alerted = alerts !== null && alerts.length > 0;
  return (
    <>
      <div class="fg-home">
        <div class="fg-home__first">
          {headlines.length > 0 ? (
            <Marquee
              tone="news"
              badge={t('home.breakingNews')}
              label={t('home.breakingNews')}
              items={headlines}
            />
          ) : null}
          <div class="fg-home__head">
            <img
              class="fg-home__mandala"
              src={`${ART}/mandala.webp`}
              width={640}
              height={305}
              alt=""
            />
            <div class="fg-home__top">
              <p class="fg-brand">
                <img src={`${ART}/logo-mark.webp`} width={280} height={166} alt="" />
                <span>{t('app.name')}</span>
              </p>
              <div class="fg-home__tools">
                <button
                  type="button"
                  class="fg-round"
                  aria-label={t('fg.home.search')}
                  aria-haspopup="dialog"
                  onClick={() => {
                    searching.value = true;
                  }}
                >
                  <Icon name="search" size={20} />
                </button>
                <a
                  class="fg-round"
                  href={hrefFor('alerts')}
                  aria-label={t('fg.profile.notifications')}
                >
                  <Icon name="bell" size={20} />
                  {alerted ? <i class="fg-round__dot" /> : null}
                </a>
              </div>
            </div>
            <h1 id="screen-title" tabIndex={-1}>
              {name === '' ? hello : `${hello}, ${name}`} <span aria-hidden="true">👋</span>
            </h1>
            <a class="fg-home__city" href={hrefFor('ghats')}>
              <img src={`${ART}/pin.svg`} width={144} height={144} alt="" />
              {t('home.city')}
              <Icon name="chevron" size={14} />
            </a>
          </div>
          <AlertBanner alerts={alerts} />
          <div class="fg-home__columns">
            <div>
              <section class="fg-home__banner" aria-label={t('fg.home.banner')}>
                <img src={`${ART}/hero.webp`} width={1400} height={462} alt="" aria-hidden="true" />
                <span class="fg-home__kicker">{t('fg.home.kicker')}</span>
                <h2>{t('fg.home.heroTitle')}</h2>
                <p>
                  <Icon name="calendar" size={14} />
                  {t('fg.home.dates')}
                </p>
              </section>
              <Countdown />
              {EVENT.datesConfirmed ? null : <p class="note">{t('home.countdown.pending')}</p>}
              {/* Sample ads only; real sponsored content needs counsel and a source (OQ-044). */}
              {SHOW_SAMPLES ? (
                <Marquee
                  tone="ad"
                  badge={t('home.sponsored')}
                  label={t('home.sponsored')}
                  items={ADS}
                />
              ) : null}
            </div>
            <div>
              <ul class="fg-tiles">
                {visibleTiles().map((tile) => (
                  <li key={tile.id}>
                    <a class="fg-card" href={hrefFor(tile.id)}>
                      <img src={`${ART}/${tile.art}.svg`} width={144} height={144} alt="" />
                      {t(tile.label)}
                    </a>
                  </li>
                ))}
              </ul>
              {UPDATES_TAB ? (
                <>
                  <div class="fg-section-head">
                    <h2>{t('fg.home.updates')}</h2>
                    <a href={hrefFor('updates')}>
                      {t('fg.home.viewAll')}
                      <span aria-hidden="true">→</span>
                    </a>
                  </div>
                  {shown === undefined ? (
                    <a
                      class="fg-card fg-update"
                      href={hrefFor(news === undefined ? 'ghats' : 'updates')}
                    >
                      <span class="fg-update__icon">
                        <img src={`${ART}/updates.svg`} width={144} height={144} alt="" />
                      </span>
                      <span>
                        <b>{news === undefined ? t('fg.home.updateFallback') : news.title}</b>
                        <small>
                          {news === undefined ? (
                            t('fg.home.updateFallbackSub')
                          ) : (
                            <>
                              {news.source}
                              <i>•</i>
                              {newsWhen(news)}
                            </>
                          )}
                        </small>
                      </span>
                    </a>
                  ) : (
                    <a class="fg-card fg-update" href={hrefFor('updates')}>
                      <span class="fg-update__icon">
                        <img src={`${ART}/updates.svg`} width={144} height={144} alt="" />
                      </span>
                      <span>
                        <b>{shown.title}</b>
                        <small>
                          {todays.length > 0 ? t('fg.home.today') : t('fg.home.next')}
                          <i>•</i>
                          {formatClock(startOf(shown))}
                          <i>•</i>
                          {shown.venue}
                        </small>
                        {(todays.length > 0 ? todays.length : (upcoming?.items.length ?? 0)) > 1 ? (
                          <small>
                            {t('fg.home.moreEvents', {
                              n:
                                (todays.length > 0
                                  ? todays.length
                                  : (upcoming?.items.length ?? 0)) - 1,
                            })}
                          </small>
                        ) : null}
                      </span>
                    </a>
                  )}
                </>
              ) : null}
            </div>
          </div>
          <AroundYou weather={weather} />
        </div>
        <div class="fg-home__more">
          <p class="disclaimer">{t('app.disclaimer')}</p>
          {weather === null ? null : (
            <p class="note page-foot">
              <a href={WEATHER_CREDIT_URL} target="_blank" rel="noopener noreferrer">
                {t('home.weather.credit')}
              </a>
            </p>
          )}
        </div>
      </div>
      {searching.value ? (
        <SearchSheet
          onClose={() => {
            searching.value = false;
          }}
        />
      ) : null}
    </>
  );
}
