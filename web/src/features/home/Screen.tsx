import { useLiveAlerts } from '../../shared/data/alerts';
import { useLiveNews } from '../../shared/data/news';
import {
  useLiveWeather,
  WEATHER_CREDIT_URL,
  type WeatherCondition,
} from '../../shared/data/weather';
import { SHOW_SAMPLES } from '../../shared/flags/flags';
import { ADS, HEADLINES } from '../../shared/data/fixtures-home';
import { countdown, EVENT, now } from '../../shared/data/time';
import { formatNumber, pair, t, type MessageKey } from '../../shared/i18n/i18n';
import { hrefFor, type RouteId } from '../../app/router';
import { AlertBanner } from '../../shared/ui/AlertBanner';
import { Icon, type IconName } from '../../shared/ui/Icon';
import { Bi } from '../../shared/ui/Bi';
import { Marquee } from '../../shared/ui/Marquee';
import { PanchangStrip } from '../../shared/ui/PanchangStrip';
import { CountUp } from '../../shared/ui/motion/CountUp';
import { WeatherGlyph } from '../../shared/ui/motion/WeatherGlyph';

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

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

const DOTS = 36;

/** One countdown unit: a ring of dots, lit in proportion to how much of the unit is left. */
function Ring({
  value,
  text,
  of,
  label,
}: {
  readonly value: number;
  readonly text: string;
  readonly of: number;
  readonly label: MessageKey;
}) {
  const lit = Math.max(0, Math.min(DOTS, Math.round((value / of) * DOTS)));
  return (
    <li class="ring">
      <div class="ring__face">
        <svg class="ring__dots" viewBox="0 0 100 100" aria-hidden="true">
          {Array.from({ length: DOTS }, (_, index) => {
            const angle = (index / DOTS) * 2 * Math.PI - Math.PI / 2;
            return (
              <circle
                key={index}
                cx={50 + 44 * Math.cos(angle)}
                cy={50 + 44 * Math.sin(angle)}
                r={3.2}
                class={index < lit ? 'ring__dot ring__dot--lit' : 'ring__dot'}
              />
            );
          })}
        </svg>
        <span class="ring__value">{text}</span>
      </div>
      <span class="ring__label">{t(label)}</span>
    </li>
  );
}

/** Decorative sunrise over the river and ghat steps behind the countdown. Hidden from assistive technology. */
function Sunrise() {
  return (
    <svg
      class="countdown__art"
      viewBox="0 0 360 200"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="countdown-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#fde68a" stop-opacity="0" />
          <stop offset="1" stop-color="#fb923c" stop-opacity="0.4" />
        </linearGradient>
      </defs>
      <rect width="360" height="200" fill="url(#countdown-sky)" />
      <circle cx="324" cy="44" r="24" fill="#fde68a" opacity="0.55" />
      <path
        d="M0 150c40-14 80 14 120 0s80-14 120 0 80 14 120 0v50H0z"
        fill="#0b4f2a"
        opacity="0.5"
      />
      <path
        d="M0 170c40-12 80 12 120 0s80-12 120 0 80 12 120 0v30H0z"
        fill="#052e1a"
        opacity="0.65"
      />
      <path d="M20 200v-14h40v-14h40v-14h40v42z" fill="#052e1a" opacity="0.75" />
      <circle cx="52" cy="176" r="3" fill="#fde047" />
      <circle cx="92" cy="162" r="3" fill="#fde047" />
      <circle cx="132" cy="148" r="3" fill="#fde047" />
    </svg>
  );
}

function CountdownCard() {
  const state = countdown(now.value);
  return (
    <section class="countdown" aria-labelledby="countdown-title">
      <Sunrise />
      <h2 id="countdown-title" class="countdown__title">
        <Bi k="home.countdown.title" />
      </h2>
      {state.phase === 'before' ? (
        <ul class="countdown__rings">
          <Ring
            value={state.days}
            text={formatNumber(state.days)}
            of={365}
            label="home.countdown.days"
          />
          <Ring value={state.hours} text={pad(state.hours)} of={24} label="home.countdown.hours" />
          <Ring
            value={state.minutes}
            text={pad(state.minutes)}
            of={60}
            label="home.countdown.minutes"
          />
          <Ring
            value={state.seconds}
            text={pad(state.seconds)}
            of={60}
            label="home.countdown.seconds"
          />
        </ul>
      ) : (
        <p class="countdown__phase">
          {state.phase === 'during' ? t('home.countdown.during') : t('home.countdown.after')}
        </p>
      )}
      {EVENT.datesConfirmed ? null : <p class="countdown__note">{t('home.countdown.pending')}</p>}
    </section>
  );
}

const CONDITION_TEXT: Readonly<Record<WeatherCondition, MessageKey>> = {
  clear: 'weather.cond.clear',
  partly: 'weather.cond.partly',
  cloudy: 'weather.cond.cloudy',
  rain: 'weather.cond.rain',
  thunder: 'weather.cond.thunder',
  fog: 'weather.cond.fog',
};

/** The weather now, from MET Norway through our own server; "unavailable" when it is not switched on. */
function WeatherStrip({ live }: { readonly live: ReturnType<typeof useLiveWeather> }) {
  return (
    <section
      class="weather"
      data-weather-live={live === null ? undefined : 'true'}
      data-cond={live?.condition ?? undefined}
      aria-labelledby="weather-title"
    >
      {live === null ? <Icon name="cloud" /> : <WeatherGlyph condition={live.condition} />}
      <div class="weather__body">
        <div class="weather__top">
          <h2 id="weather-title" class="weather__city">
            <Bi k="home.city" />
          </h2>
          {live === null ? null : (
            <span class="weather__hero">
              <CountUp value={live.tempC} suffix="°C" className="weather__temp" />
              {live.condition === null ? null : (
                <span class="weather__cond">{t(CONDITION_TEXT[live.condition])}</span>
              )}
            </span>
          )}
        </div>
        {live === null ? (
          <p class="weather__status">{t('home.weather.unavailable')}</p>
        ) : (
          <p class="weather__pills">
            {live.feelsLikeC === undefined ? null : (
              <span class="weather__pill">
                {t('home.weather.feelsLike', { temp: live.feelsLikeC })}
              </span>
            )}
            <span class="weather__pill">
              {t('home.weather.humidity')} <CountUp value={live.humidity} suffix="%" />
            </span>
            <span class="weather__pill">
              {t('home.weather.wind')} <CountUp value={live.windKmh} /> {t('home.weather.kmh')}
            </span>
            {live.rainMm !== null && live.rainMm > 0 ? (
              <span class="weather__pill">{t('home.weather.rainMm', { mm: live.rainMm })}</span>
            ) : null}
          </p>
        )}
      </div>
    </section>
  );
}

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

export default function HomeScreen() {
  const alerts = useLiveAlerts();
  const live = useLiveNews();
  const weather = useLiveWeather();
  const headlines = headlineItems(live);
  return (
    <>
      <AlertBanner alerts={alerts} />
      <WeatherStrip live={weather} />
      {headlines.length > 0 ? (
        <Marquee
          tone="news"
          badge={t('home.breakingNews')}
          label={t('home.breakingNews')}
          items={headlines}
        />
      ) : null}
      {/* The strip holds sample ads only; real sponsored content needs counsel and a source (OQ-044). */}
      {SHOW_SAMPLES ? (
        <Marquee tone="ad" badge={t('home.sponsored')} label={t('home.sponsored')} items={ADS} />
      ) : null}
      <section class="hero">
        <img
          class="hero-logo"
          src="/hero-logo.png"
          width={200}
          height={239}
          alt="Pushkara Mitra, your companion at the Godavari"
          decoding="async"
        />
        <h1 id="screen-title" tabIndex={-1} class="visually-hidden">
          <Bi k="app.name" />
        </h1>
      </section>
      <CountdownCard />
      <PanchangStrip />
      <section class="section" aria-labelledby="quick-title">
        <h2 id="quick-title" class="section__title">
          <Bi k="home.quickAccess" />
        </h2>
        <ul class="quick-grid">
          {QUICK_CARDS.map((card) => (
            <li key={card.id}>
              <a class={`qcard qcard--${card.tone}`} href={hrefFor(card.id)}>
                <span class="qcard__icon">
                  <Icon name={card.icon} />
                </span>
                <span class="qcard__title">{t(card.title)}</span>
                <span class="qcard__sub">{pair(card.title).secondary ?? t(card.subtitle)}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>
      <p class="disclaimer">
        <Bi k="app.disclaimer" stacked />
      </p>
      {weather === null ? null : (
        <p class="note page-foot">
          <a href={WEATHER_CREDIT_URL} target="_blank" rel="noopener noreferrer">
            {t('home.weather.credit')}
          </a>
        </p>
      )}
    </>
  );
}
