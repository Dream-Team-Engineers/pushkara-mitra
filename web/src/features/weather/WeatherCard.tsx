import { useEffect, useId, useRef } from 'preact/hooks';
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
import { computePanchang, to12Hour } from '../../shared/panchang/panchang';
import { Icon } from '../../shared/ui/Icon';
import { WeatherGlyph } from '../../shared/ui/motion/WeatherGlyph';
import { ErrorState, Skeleton } from '../../shared/ui/Status';

/**
 * The weather as one warm card, drawn like the Panchangam card (same sizes, colours and layout):
 * now, humidity, wind, pressure, sunrise and sunset, then the next hours and seven days. It reads
 * the same MET Norway reply the Home tile uses; a part the reply does not carry is left out.
 */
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

const HOURS = 8;
const tag = (): string => `${locale.value}-IN-u-nu-latn`;
const deg = (value: number): string => `${formatNumber(value)}°C`;
const conditionText = (condition: WeatherCondition | null): string =>
  condition === null ? '' : t(CONDITION_TEXT[condition]);
const compass = (from: number): MessageKey =>
  DIRECTIONS[Math.round(from / 45) % 8] ?? 'weather.dir.n';

/** "11 AM", in India time. */
const hourLabel = (time: string): string =>
  new Intl.DateTimeFormat(tag(), { hour: 'numeric', hour12: true, timeZone: 'Asia/Kolkata' })
    .format(Date.parse(time))
    .toUpperCase();

/** A YYYY-MM-DD India-time day as a date, so the zone of the device never moves it. */
const dayOf = (date: string): number => Date.parse(`${date}T12:00:00+05:30`);
const dayLabel = (date: string): string =>
  new Intl.DateTimeFormat(tag(), {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(dayOf(date));

function Tile({
  condition,
  label,
  value,
}: {
  readonly condition: WeatherCondition | null;
  readonly label: string;
  readonly value: string;
}) {
  return (
    <div class="pg__tile">
      <span class="pg__tile-icon wx-tile-glyph">
        <WeatherGlyph condition={condition} size={34} />
      </span>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function Hour({ hour, first }: { readonly hour: HourlyForecast; readonly first: boolean }) {
  return (
    <Tile
      condition={hour.condition}
      label={first ? t('weather.page.now') : hourLabel(hour.time)}
      value={`${deg(hour.tempC)} ${conditionText(hour.condition)}`.trim()}
    />
  );
}

function Day({ day }: { readonly day: DailyForecast }) {
  return (
    <Tile
      condition={day.condition}
      label={dayLabel(day.date)}
      value={`${deg(day.highC)} / ${deg(day.lowC)}`}
    />
  );
}

function Body({ weather }: { readonly weather: Weather }) {
  const sky = computePanchang(now.value, locale.value);
  const hourly = (weather.hourly ?? []).slice(0, HOURS);
  const daily = weather.daily ?? [];
  return (
    <>
      <p class="pg__row wx-now">
        <WeatherGlyph condition={weather.condition} size={44} />
        <strong>{deg(weather.tempC)}</strong>
        <span>{conditionText(weather.condition)}</span>
      </p>
      {weather.highC === undefined || weather.lowC === undefined ? null : (
        <p class="pg__row">
          <Icon name="pin" size={18} />
          {t('weather.page.highLow', {
            high: formatNumber(weather.highC),
            low: formatNumber(weather.lowC),
          })}
        </p>
      )}
      <p class="pg__row pg__sun">
        <span>
          <Icon name="sunrise" size={18} />
          {t('panchang.sunrise', { time: to12Hour(sky.sunrise) })}
        </span>
        <span>
          <Icon name="sunrise" size={18} />
          {t('panchang.sunset', { time: to12Hour(sky.sunset) })}
        </span>
      </p>
      <ul class="pg__chips">
        <li>
          {t('weather.page.humidity')}: {formatNumber(weather.humidity)}%
        </li>
        <li>
          {t('weather.page.wind')}: {formatNumber(weather.windKmh)} km/h
          {weather.windFromDeg === undefined ? '' : ` ${t(compass(weather.windFromDeg))}`}
        </li>
        {weather.pressureHpa === undefined ? null : (
          <li>
            {t('weather.page.pressure')}: {formatNumber(weather.pressureHpa)} hPa
          </li>
        )}
      </ul>
      {hourly.length === 0 || daily.length === 0 ? (
        <p class="pg__note">
          <Icon name="info" size={20} />
          <span>{t('weather.page.noForecast')}</span>
        </p>
      ) : (
        <details class="pg__more" open>
          <summary>
            <Icon name="clock" size={22} />
            <span>{t('weather.page.hourly')}</span>
            <Icon name="chevron" size={20} />
          </summary>
          <dl class="pg__tiles">
            {hourly.map((hour, index) => (
              <Hour key={hour.time} hour={hour} first={index === 0} />
            ))}
          </dl>
          <p class="pg__more-title">{t('weather.page.forecast')}</p>
          <dl class="pg__tiles">
            {daily.map((day) => (
              <Day key={day.date} day={day} />
            ))}
          </dl>
        </details>
      )}
      <p class="pg__note">
        <Icon name="info" size={20} />
        <span>{t('weather.page.unverified')}</span>
      </p>
      <p class="pg__note">
        <Icon name="info" size={20} />
        <span>
          {t('home.weather.credit')}{' '}
          <a href={WEATHER_CREDIT_URL} target="_blank" rel="noopener noreferrer">
            MET Norway
          </a>
        </span>
      </p>
    </>
  );
}

export function WeatherCard() {
  const titleId = useId();
  const state = useResource(weatherResource);
  const weather = state.status === 'ready' ? state.data : null;
  return (
    <section class="pg" aria-labelledby={titleId}>
      <img class="pg__art" src="/design/panchang-art.webp" alt="" aria-hidden="true" />
      <div class="pg__head">
        <span class="pg__badge">
          <WeatherGlyph condition={weather?.condition ?? null} size={32} />
        </span>
        <div>
          <h2 id={titleId}>{t('weather.page.title')}</h2>
          <p>({t('home.city')})</p>
        </div>
      </div>
      {state.status === 'loading' ? <Skeleton lines={4} /> : null}
      {state.status === 'error' ? (
        <ErrorState
          onRetry={() => {
            void weatherResource.refresh();
          }}
        />
      ) : null}
      {state.status === 'ready' && weather === null ? (
        <p class="pg__note">
          <Icon name="info" size={20} />
          <span>{t('weather.page.unavailable')}</span>
        </p>
      ) : null}
      {weather === null ? null : <Body weather={weather} />}
    </section>
  );
}

/** The same card as a pop-up, opened like the Panchangam one (modal, Escape and outside tap close). */
export function WeatherPopup({ onClose }: { readonly onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      class="pg-pop"
      ref={dialog}
      aria-label={t('weather.page.title')}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <button
        type="button"
        class="pg-pop__close"
        aria-label={t('language.close')}
        onClick={() => {
          dialog.current?.close();
        }}
      >
        <Icon name="close" size={20} />
      </button>
      <WeatherCard />
    </dialog>
  );
}
