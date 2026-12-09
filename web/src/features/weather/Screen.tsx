import { useSignal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { hrefFor } from '../../app/router';
import {
  weatherResource,
  WEATHER_CREDIT_URL,
  type DailyForecast,
  type HourlyForecast,
  type Weather,
  type WeatherCondition,
} from '../../shared/data/weather';
import { useResource } from '../../shared/data/useResource';
import { now } from '../../shared/data/time';
import { formatNumber, locale, t, type MessageKey } from '../../shared/i18n/i18n';
import { computePanchang } from '../../shared/panchang/panchang';
import { Icon } from '../../shared/ui/Icon';
import { LanguageButton } from '../../shared/ui/LanguageSheet';
import { WeatherGlyph } from '../../shared/ui/motion/WeatherGlyph';
import { ErrorState, Skeleton } from '../../shared/ui/Status';
import './weather.css';

/**
 * Weather screen (/weather), opened from the Home weather card: the current conditions, the next
 * hours and seven days for Rajamahendravaram, from the same MET Norway reply the Home card uses.
 * Nothing here is invented: a part the reply does not carry is left out, never filled in.
 */
type Tab = 'today' | 'hourly' | 'week';

const TABS: readonly (readonly [Tab, MessageKey])[] = [
  ['today', 'weather.page.today'],
  ['hourly', 'weather.page.hourly'],
  ['week', 'weather.page.week'],
];

const CONDITION_TEXT: Readonly<Record<WeatherCondition, MessageKey>> = {
  clear: 'weather.cond.clear',
  partly: 'weather.cond.partly',
  cloudy: 'weather.cond.cloudy',
  rain: 'weather.cond.rain',
  thunder: 'weather.cond.thunder',
  fog: 'weather.cond.fog',
};

const DIRECTIONS: readonly MessageKey[] = [
  'weather.dir.n',
  'weather.dir.ne',
  'weather.dir.e',
  'weather.dir.se',
  'weather.dir.s',
  'weather.dir.sw',
  'weather.dir.w',
  'weather.dir.nw',
];

const TODAY_HOURS = 7;
const ART = '/design/home';

const tag = (): string => `${locale.value}-IN-u-nu-latn`;

const conditionText = (condition: WeatherCondition | null): string =>
  condition === null ? '' : t(CONDITION_TEXT[condition]);

/** "11 AM", in India time. */
const hourLabel = (time: string): string =>
  new Intl.DateTimeFormat(tag(), { hour: 'numeric', hour12: true, timeZone: 'Asia/Kolkata' })
    .format(Date.parse(time))
    .toUpperCase();

/** A YYYY-MM-DD India-time day as a date, so the zone of the device never moves it. */
const dayOf = (date: string): number => Date.parse(`${date}T12:00:00+05:30`);

const weekday = (date: string): string =>
  new Intl.DateTimeFormat(tag(), { weekday: 'short', timeZone: 'Asia/Kolkata' }).format(
    dayOf(date),
  );

const dayMonth = (date: string): string =>
  new Intl.DateTimeFormat(tag(), {
    day: '2-digit',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(dayOf(date));

const deg = (value: number): string => `${formatNumber(value)}°C`;

function compass(from: number): MessageKey {
  return DIRECTIONS[Math.round(from / 45) % 8] ?? 'weather.dir.n';
}

function advisory(hourly: readonly HourlyForecast[]): MessageKey | null {
  if (hourly.length === 0) return null;
  const ahead = hourly.slice(0, 24);
  if (ahead.some((hour) => hour.condition === 'thunder')) return 'weather.page.advisoryThunder';
  if (ahead.some((hour) => hour.condition === 'rain')) return 'weather.page.advisoryRain';
  return 'weather.page.advisoryClear';
}

function Header() {
  return (
    <div class="wx-head">
      <div class="wx-head__bar">
        <p class="sf-brand">
          <img src={`${ART}/logo-mark.webp`} width={280} height={166} alt="" />
          <span>{t('app.name')}</span>
        </p>
        <div class="wx-head__end">
          <a class="fg-icon-button" href={hrefFor('home')} aria-label={t('nav.back')}>
            <Icon name="back" size={24} />
          </a>
          <a class="fg-icon-button" href={hrefFor('alerts')} aria-label={t('alerts.title')}>
            <Icon name="bell" size={22} />
          </a>
          <LanguageButton />
        </div>
      </div>
      <h1 id="screen-title" tabIndex={-1}>
        {t('weather.page.title')}
      </h1>
      <p class="wx-head__sub">{t('weather.page.subtitle')}</p>
    </div>
  );
}

function Hero({ weather }: { readonly weather: Weather }) {
  return (
    <section class="wx-hero" aria-label={t('weather.page.title')}>
      <div class="wx-hero__now">
        <WeatherGlyph condition={weather.condition} size={92} />
        <div>
          <p class="wx-hero__temp">{deg(weather.tempC)}</p>
          <p class="wx-hero__cond">{conditionText(weather.condition)}</p>
        </div>
      </div>
      <div class="wx-hero__where">
        <p class="wx-hero__city">
          <img src={`${ART}/pin.svg`} width={22} height={22} alt="" />
          {t('home.city')}
        </p>
        {weather.feelsLikeC === undefined ? null : (
          <p>{t('home.weather.feelsLike', { temp: formatNumber(weather.feelsLikeC) })}</p>
        )}
        {weather.highC === undefined || weather.lowC === undefined ? null : (
          <p>
            {t('weather.page.highLow', {
              high: formatNumber(weather.highC),
              low: formatNumber(weather.lowC),
            })}
          </p>
        )}
      </div>
    </section>
  );
}

function Fact({
  icon,
  label,
  children,
}: {
  readonly icon: ComponentChildren;
  readonly label: string;
  readonly children: ComponentChildren;
}) {
  return (
    <div class="wx-fact">
      <span class="wx-fact__icon" aria-hidden="true">
        {icon}
      </span>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

const svg = (children: ComponentChildren) => (
  <svg
    width={28}
    height={28}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    {children}
  </svg>
);

function Facts({ weather }: { readonly weather: Weather }) {
  const sky = computePanchang(now.value, locale.value);
  return (
    <dl class="wx-facts">
      <Fact
        icon={svg(<path d="M12 3C8 8.5 6 11.5 6 15a6 6 0 0 0 12 0c0-3.5-2-6.5-6-12z" />)}
        label={t('weather.page.humidity')}
      >
        {formatNumber(weather.humidity)}%
      </Fact>
      <Fact
        icon={svg(
          <>
            <path d="M3 8h10a3 3 0 1 0-3-3" />
            <path d="M3 12h15a3 3 0 1 1-3 3" />
            <path d="M3 16h7" />
          </>,
        )}
        label={t('weather.page.wind')}
      >
        {formatNumber(weather.windKmh)} km/h
        {weather.windFromDeg === undefined ? null : (
          <small>{t(compass(weather.windFromDeg))}</small>
        )}
      </Fact>
      {weather.pressureHpa === undefined ? null : (
        <Fact
          icon={svg(
            <>
              <path d="M4 17a8 8 0 1 1 16 0" />
              <path d="M12 17l4-5" />
            </>,
          )}
          label={t('weather.page.pressure')}
        >
          {formatNumber(weather.pressureHpa)} hPa
        </Fact>
      )}
      <div class="wx-fact wx-fact--sun">
        <span class="wx-fact__icon" aria-hidden="true">
          {svg(
            <>
              <path d="M3 18h18M7 18a5 5 0 0 1 10 0M12 6v3M5 10l2 2M19 10l-2 2" />
            </>,
          )}
        </span>
        <div>
          <dt>{t('weather.page.sunrise')}</dt>
          <dd>{sky.sunrise} IST</dd>
          <dt>{t('weather.page.sunset')}</dt>
          <dd>{sky.sunset} IST</dd>
        </div>
      </div>
    </dl>
  );
}

function HourCell({ hour, first }: { readonly hour: HourlyForecast; readonly first: boolean }) {
  return (
    <li class="wx-hour">
      <span>{first ? t('weather.page.now') : hourLabel(hour.time)}</span>
      <WeatherGlyph condition={hour.condition} size={34} />
      <b>{deg(hour.tempC)}</b>
      <span class="visually-hidden">{conditionText(hour.condition)}</span>
    </li>
  );
}

function DayRow({ day }: { readonly day: DailyForecast }) {
  return (
    <li class="wx-day">
      <span class="wx-day__date">
        <b>{weekday(day.date)}</b>
        <small>{dayMonth(day.date)}</small>
      </span>
      <WeatherGlyph condition={day.condition} size={36} />
      <span class="wx-day__temp">
        <b>{deg(day.highC)}</b> / {deg(day.lowC)}
        <small>{conditionText(day.condition)}</small>
      </span>
    </li>
  );
}

function Forecast({ weather }: { readonly weather: Weather }) {
  const tab = useSignal<Tab>('today');
  const hourly = weather.hourly ?? [];
  const daily = weather.daily ?? [];
  const advisoryKey = advisory(hourly);
  return (
    <>
      <div class="wx-tabs" role="tablist">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`wx-tab-${id}`}
            aria-selected={tab.value === id}
            aria-controls="wx-panel"
            onClick={() => {
              tab.value = id;
            }}
          >
            {t(label)}
          </button>
        ))}
      </div>
      <div id="wx-panel" role="tabpanel" aria-labelledby={`wx-tab-${tab.value}`}>
        {hourly.length === 0 || daily.length === 0 ? (
          <p class="note">{t('weather.page.noForecast')}</p>
        ) : tab.value === 'today' ? (
          <ul class="wx-hours wx-hours--strip">
            {hourly.slice(0, TODAY_HOURS).map((hour, index) => (
              <HourCell key={hour.time} hour={hour} first={index === 0} />
            ))}
          </ul>
        ) : tab.value === 'hourly' ? (
          <ul class="wx-hours wx-hours--grid">
            {hourly.map((hour, index) => (
              <HourCell key={hour.time} hour={hour} first={index === 0} />
            ))}
          </ul>
        ) : (
          <ul class="wx-days wx-days--list">
            {daily.map((day) => (
              <DayRow key={day.date} day={day} />
            ))}
          </ul>
        )}
      </div>
      {daily.length > 0 && tab.value !== 'week' ? (
        <section class="wx-week" aria-labelledby="wx-week-title">
          <div class="wx-week__head">
            <h2 id="wx-week-title">{t('weather.page.forecast')}</h2>
            <button
              type="button"
              onClick={() => {
                tab.value = 'week';
              }}
            >
              {t('weather.page.viewMore')}
              <Icon name="next" size={16} />
            </button>
          </div>
          <div class="wx-days-two">
            {[daily.slice(0, 3), daily.slice(3, 6)].map((column) => (
              <ul key={column[0]?.date} class="wx-days">
                {column.map((day) => (
                  <DayRow key={day.date} day={day} />
                ))}
              </ul>
            ))}
          </div>
        </section>
      ) : null}
      {advisoryKey === null ? null : (
        <section class="wx-advisory" aria-labelledby="wx-advisory-title">
          <span class="wx-advisory__badge" aria-hidden="true">
            <Icon name="alert" size={26} />
          </span>
          <div>
            <h2 id="wx-advisory-title">{t('weather.page.advisory')}</h2>
            <p>{t(advisoryKey)}</p>
          </div>
          <WeatherGlyph
            condition={advisoryKey === 'weather.page.advisoryClear' ? 'partly' : 'rain'}
            size={56}
          />
        </section>
      )}
    </>
  );
}

export default function WeatherScreen() {
  const state = useResource(weatherResource);
  const weather = state.status === 'ready' ? state.data : null;
  return (
    <div class="wx">
      <Header />
      {state.status === 'loading' ? <Skeleton lines={5} /> : null}
      {state.status === 'error' ? (
        <ErrorState
          onRetry={() => {
            void weatherResource.refresh();
          }}
        />
      ) : null}
      {state.status === 'ready' && weather === null ? (
        <p class="note">{t('weather.page.unavailable')}</p>
      ) : null}
      {weather === null ? null : (
        <>
          <Hero weather={weather} />
          <Facts weather={weather} />
          <Forecast weather={weather} />
          <p class="note wx-credit">
            {t('home.weather.credit')}{' '}
            <a href={WEATHER_CREDIT_URL} target="_blank" rel="noopener noreferrer">
              MET Norway
            </a>
          </p>
        </>
      )}
    </div>
  );
}
