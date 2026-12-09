import { useLiveAlerts } from '../../shared/data/alerts';
import { useLiveCrowd } from '../../shared/data/crowd';
import { useLiveRiver, type LiveRiver } from '../../shared/data/river';
import { useLiveWeather, type WeatherCondition } from '../../shared/data/weather';
import { crowdResource } from '../../shared/data/resources';
import { CONDITIONS_LIVE, FLAGS } from '../../shared/flags/flags';
import LegacyConditionsScreen from './LegacyScreen';
import { ageMinutes } from '../../shared/partners/partnersClient';
import {
  latestVolunteer,
  valueLabel,
  VolunteerDisclaimer,
  VolunteerUpdatesLoader,
} from '../partners/VolunteerStrip';
import { favourites, favouritesFirst } from '../../shared/prefs/favourites';
import { AlertBanner } from '../../shared/ui/AlertBanner';
import { Icon } from '../../shared/ui/Icon';
import { GhatThumb } from '../../shared/ui/GhatThumb';
import { StarButton } from '../../shared/ui/StarButton';
import { Bi } from '../../shared/ui/Bi';
import { formatClock, formatNumber, t, type MessageKey } from '../../shared/i18n/i18n';
import { ScreenHeader } from '../../shared/ui/Layout';
import { CountUp } from '../../shared/ui/motion/CountUp';
import { FlipList } from '../../shared/ui/motion/FlipList';
import { RiverWave } from '../../shared/ui/motion/RiverWave';
import { WeatherGlyph } from '../../shared/ui/motion/WeatherGlyph';
import { ResourceView } from '../../shared/ui/ResourceView';
import { SourceStamp } from '../../shared/ui/Status';
import type { GhatFixture } from '../../shared/data/fixtures';
import type { LiveCrowd } from '../../shared/data/crowd';

const WEATHER_LABELS: Readonly<Record<WeatherCondition, MessageKey>> = {
  clear: 'weather.cond.clear',
  partly: 'weather.cond.partly',
  cloudy: 'weather.cond.cloudy',
  rain: 'weather.cond.rain',
  thunder: 'weather.cond.thunder',
  fog: 'weather.cond.fog',
};

const TILES: readonly { readonly id: string; readonly title: MessageKey }[] = [
  { id: 'weather', title: 'conditions.weather' },
  { id: 'river', title: 'conditions.river' },
];

type Level = 'low' | 'moderate' | 'high' | 'noData';
const LEVEL_TEXT = {
  low: 'crowd.low',
  moderate: 'crowd.moderate',
  high: 'crowd.high',
  noData: 'crowd.noData',
} as const satisfies Record<Level, MessageKey>;
const LEVEL_BARS: Readonly<Record<Level, number>> = { low: 1, moderate: 2, high: 3, noData: 0 };

/** A small heat bar (3 steps) with its name and the level in words, so colour is never the only signal. */
function Meter({
  label,
  level,
  text = LEVEL_TEXT[level],
}: {
  readonly label: MessageKey;
  readonly level: Level;
  readonly text?: MessageKey;
}) {
  const bars = LEVEL_BARS[level];
  return (
    <div class={'meter meter--' + level}>
      <span class="meter__label">{t(label)}</span>
      <span class="meter__bars" aria-hidden="true">
        {[1, 2, 3].map((step) => (
          <span key={step} class={step <= bars ? 'meter__bar is-on' : 'meter__bar'} />
        ))}
      </span>
      <span class="meter__text">{t(text)}</span>
    </div>
  );
}

/** Volunteer river words on the same three-step bar: normal, rising, high. */
const RIVER_LEVEL: Readonly<Record<string, Level>> = {
  normal: 'low',
  rising: 'moderate',
  high: 'high',
};

/** The three-step river word for an official reading, in the same words volunteers use. */
const GAUGE_WORDS: Readonly<Record<LiveRiver['status'], MessageKey>> = {
  low: 'pv.river.normal',
  moderate: 'pv.river.rising',
  high: 'pv.river.high',
};

/**
 * Official gauge readings for the two Godavari stations (not per ghat: a gauge is one place on the
 * river). The level word comes from the gauge's own warning and danger levels and is information only.
 */
function RiverGauge({ items }: { readonly items: readonly LiveRiver[] }) {
  return (
    <div class="tile__gauges">
      {items.map((item) => (
        <div key={item.id} class="tile__gauge">
          <RiverWave level={item.status} />
          <p class="tile__val">
            {t('conditions.riverGauge', {
              station: item.name,
              level: formatNumber(item.levelM),
            })}
          </p>
          <p class="tile__sub">
            {t(GAUGE_WORDS[item.status])} ·{' '}
            {t('conditions.riverGaugeAsOf', { time: formatClock(Date.parse(item.observedAt)) })}
          </p>
        </div>
      ))}
      <p class="tile__sub">{t('conditions.riverGaugeNote')}</p>
    </div>
  );
}

function GhatConditions({
  ghat,
  live,
}: {
  readonly ghat: GhatFixture;
  readonly live: LiveCrowd | null;
}) {
  const volunteerCrowd = FLAGS.partners ? latestVolunteer('crowd', ghat.id) : null;
  const volunteerRiver = FLAGS.partners ? latestVolunteer('river', ghat.id) : null;
  const official = live?.[ghat.id];
  // The official reading wins for crowd; a volunteer report fills in when there is none.
  const crowd: Level =
    official ??
    (volunteerCrowd !== null && volunteerCrowd.value in LEVEL_BARS
      ? (volunteerCrowd.value as Level)
      : ghat.crowd);
  const crowdFromVolunteer =
    official === undefined && crowd !== ghat.crowd && volunteerCrowd !== null;
  const river: Level =
    volunteerRiver === null ? 'noData' : (RIVER_LEVEL[volunteerRiver.value] ?? 'noData');
  const riverText = volunteerRiver === null ? null : valueLabel('river', volunteerRiver.value);
  const newest = [crowdFromVolunteer ? volunteerCrowd : null, volunteerRiver]
    .flatMap((update) => (update === null ? [] : [Date.parse(update.reportedAt)]))
    .sort((x, y) => y - x)[0];
  return (
    <li class="card cond-card" data-flip-id={ghat.id}>
      <div class="ghat-card__top">
        <GhatThumb ghatId={ghat.id} />
        <h3 class="card__title ghat-card__name">{ghat.name}</h3>
        <StarButton ghatId={ghat.id} />
      </div>
      <div class="meter-row">
        <Meter label="meter.crowd" level={crowd} />
        <Meter
          label="meter.river"
          level={river}
          {...(riverText === null ? {} : { text: riverText })}
        />
      </div>
      <RiverWave level={river} />
      {newest === undefined ? null : (
        <p class="cond-card__note">
          {t('pv.strip.title')} ·{' '}
          {t('pv.strip.age', { minutes: ageMinutes(new Date(newest).toISOString()) })}
        </p>
      )}
      <details class="cond-card__source">
        <summary>{t('conditions.sourceMore')}</summary>
        <SourceStamp meta={ghat} />
      </details>
    </li>
  );
}

/**
 * Crowd and river level per ghat come from staff readings and, when switched on, from volunteer
 * reports (marked "From a volunteer", never an official figure). With no report the meter says "No data"
 * instead of a made-up level. Crowd levels are estimates and never safety instructions.
 */
export function LiveConditionsScreen() {
  const live = useLiveCrowd();
  return (
    <>
      <ScreenHeader titleKey="module.conditions.title" subtitleKey="module.conditions.subtitle" />
      {FLAGS.partners ? <VolunteerUpdatesLoader /> : null}
      <section class="section" aria-labelledby="crowd-title">
        <h2 id="crowd-title" class="section__title">
          <Bi k="conditions.crowd" />
        </h2>
        <ResourceView
          resource={crowdResource}
          render={(items) => {
            const ordered = favouritesFirst(items, favourites.value);
            return (
              <>
                <FlipList orderKey={ordered.map((ghat) => ghat.id).join(',')}>
                  {ordered.map((ghat) => (
                    <GhatConditions key={ghat.id} ghat={ghat} live={live} />
                  ))}
                </FlipList>
                <p class="note note--flush">{t('conditions.crowdNote')}</p>
                {FLAGS.partners ? <VolunteerDisclaimer /> : null}
              </>
            );
          }}
        />
      </section>
      <ConditionsExtras />
    </>
  );
}

/** Weather, river gauge and safety notes. Shown under the ghat list on the Ghats screen (owner, 7 Dec 2026). */
export function ConditionsExtras() {
  const weather = useLiveWeather();
  const gauges = useLiveRiver();
  const alerts = useLiveAlerts();
  return (
    <>
      <ul class="tile-grid">
        {TILES.map((tile) => (
          <li key={tile.id} class="tile">
            <h2 class="tile__title">
              {tile.id === 'river' ? <Icon name="waves" size={22} /> : null}
              {t(tile.title)}
            </h2>
            {tile.id === 'weather' && weather !== null ? (
              <div class="tile__live">
                <WeatherGlyph condition={weather.condition} />
                <div>
                  <p class="tile__val">
                    <CountUp value={weather.tempC} suffix="°C" />
                  </p>
                  <p class="tile__sub">
                    {weather.feelsLikeC === undefined
                      ? ''
                      : `${t('home.weather.feelsLike', { temp: weather.feelsLikeC })} · `}
                    {weather.condition === null ? '' : `${t(WEATHER_LABELS[weather.condition])} · `}
                    {t('home.weather.humidity')} <CountUp value={weather.humidity} suffix="%" />
                  </p>
                </div>
              </div>
            ) : tile.id === 'river' ? (
              gauges !== null ? (
                <RiverGauge items={gauges} />
              ) : (
                <div class="tile__gauges">
                  <p class="tile__sub">{t('conditions.riverThresholds')}</p>
                </div>
              )
            ) : (
              <div class="tile__live">
                <img src="/design/home/weather.svg" width={56} height={56} alt="" />
                <p>{t('crowd.noData')}</p>
              </div>
            )}
          </li>
        ))}
      </ul>
      <section class="section" aria-labelledby="safety-title">
        <h2 id="safety-title" class="section__title">
          <Icon name="megaphone" size={24} />
          <Bi k="conditions.safety" />
        </h2>
        {alerts !== null && alerts.length > 0 ? (
          <>
            <AlertBanner alerts={alerts} flush />
            <p class="note note--flush">{t('conditions.safetyNote')}</p>
          </>
        ) : (
          <div class="sf-none">
            <img src="/design/safety-shield.webp" width={212} height={122} alt="" />
            <div>
              <h3>{t('conditions.noneVerified')}</h3>
              <p>{t('conditions.safetyNote')}</p>
            </div>
          </div>
        )}
      </section>
    </>
  );
}

/**
 * Production keeps the previous Conditions screen (`LegacyScreen.tsx`, as released in production
 * release 10) until the owner approves the live one. ROLLBACK or hold: see VITE_CONDITIONS_LIVE in
 * vite.config.ts.
 */
export default function ConditionsScreen() {
  return CONDITIONS_LIVE ? <LiveConditionsScreen /> : <LegacyConditionsScreen />;
}
