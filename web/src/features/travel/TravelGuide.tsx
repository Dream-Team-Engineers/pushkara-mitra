import { hrefFor } from '../../app/router';
import { directionsUrl, TOURISM_SPOTS } from '../../shared/data/tourism';
import { TRAVEL_LINKS } from '../../shared/data/sourceLinks';
import {
  GHAT_SHUTTLES,
  GUIDE_MODES,
  GUIDE_ROWS,
  SHUTTLE_FIELDS,
  type GuideMode,
  type GuideRow,
} from '../../shared/data/travelGuide';
import { travelLiveResource } from '../../shared/data/travel';
import { useResource } from '../../shared/data/useResource';
import { locale, t, type MessageKey } from '../../shared/i18n/i18n';
import { Icon, type IconName } from '../../shared/ui/Icon';
import { ScreenHeader } from '../../shared/ui/Layout';
import { LinkCards } from '../../shared/ui/LinkCards';
import { FlipList } from '../../shared/ui/motion/FlipList';
import { Skeleton } from '../../shared/ui/Status';
import { HubCard } from './HubCard';

const ICON: Readonly<Record<GuideMode, IconName>> = {
  train: 'train',
  bus: 'bus',
  flight: 'plane',
  road: 'car',
};

const TITLE: Readonly<Record<GuideMode, MessageKey>> = {
  train: 'travel.mode.train',
  bus: 'travel.mode.bus',
  flight: 'travel.mode.flight',
  road: 'travel.mode.road',
};

const BOOKING: Readonly<Record<GuideMode, readonly string[]>> = {
  train: ['irctc'],
  bus: ['apsrtc'],
  flight: ['aai-rja'],
  road: [],
};

const FIELD_LABEL: Readonly<Record<(typeof SHUTTLE_FIELDS)[number], MessageKey>> = {
  boarding: 'travel.shuttle.boarding',
  route: 'travel.shuttle.route',
  time: 'travel.shuttle.time',
  frequency: 'travel.shuttle.frequency',
  fare: 'travel.shuttle.fare',
  dropoff: 'travel.shuttle.dropoff',
  walk: 'travel.shuttle.walk',
};

function RouteRow({ row }: { readonly row: GuideRow }) {
  return (
    <div>
      <p>{t(row.textKey)}</p>
      <p class="card__meta">
        {row.distance === null ? null : <span class="weather__pill">{row.distance}</span>}{' '}
        {row.awaiting ? <span class="weather__pill">{t('travel.guide.awaiting')}</span> : null}
      </p>
      {row.sources.length === 0 ? null : (
        <p class="stamp">
          {t('travel.guide.sources')}:{' '}
          {row.sources.map((source, index) => (
            <span key={source.url}>
              {index > 0 ? ' · ' : ''}
              <a href={source.url} target="_blank" rel="noopener noreferrer">
                {source.name}
              </a>
            </span>
          ))}
          {` · ${t('travel.guide.read', { date: row.retrieved })}`}
          {row.sourceUpdated === null
            ? ''
            : ` · ${t('travel.guide.updated', { date: row.sourceUpdated })}`}
        </p>
      )}
    </div>
  );
}

/**
 * Transport Guide: photo hero, how to reach Rajamahendravaram (one accordion per mode with sourced
 * rows, live stops and operator links), government shuttle cards per ghat and a travel advisory.
 * Behind VITE_TRAVEL_GUIDE (off); the screen shown instead is `TravelDesign`. No
 * fare, time or frequency is shown unless an official source states it (OQ-055). No location
 * is read, kept or logged here.
 */
export default function TravelGuide() {
  const live = useResource(travelLiveResource);
  const hubs = live.status === 'ready' ? live.data : null;
  const lang = locale.value;
  return (
    <>
      <ScreenHeader titleKey="module.travel.title" subtitleKey="module.travel.subtitle" />
      <section class="section" aria-labelledby="tg-reach">
        <h2 id="tg-reach" class="section__title">
          {t('travel.guide.reach')}
        </h2>
        <div class="tg-list">
          {GUIDE_MODES.map((mode) => {
            const rows = GUIDE_ROWS.filter((row) => row.mode === mode);
            const modeHubs = hubs === null ? [] : hubs.filter((hub) => hub.mode === mode);
            const links = TRAVEL_LINKS.filter((link) => BOOKING[mode].includes(link.id));
            return (
              <details key={mode} class="card ghat-card" name="travel-mode">
                <summary class="ghat-card__summary">
                  <span class="ghat-card__top">
                    <span class="link-card__icon link-card__icon--saffron">
                      <Icon name={ICON[mode]} />
                    </span>
                    <h3 class="card__title ghat-card__name">{t(TITLE[mode])}</h3>
                  </span>
                </summary>
                <div class="ghat-card__more">
                  {rows.map((row) => (
                    <RouteRow key={row.id} row={row} />
                  ))}
                  {modeHubs.length > 0 ? (
                    <>
                      <h4 class="card__meta">{t('travel.guide.live')}</h4>
                      <FlipList orderKey={modeHubs.map((hub) => hub.id).join(',')}>
                        {modeHubs.map((hub) => (
                          <HubCard key={hub.id} hub={hub} />
                        ))}
                      </FlipList>
                    </>
                  ) : live.status === 'loading' && mode !== 'road' ? (
                    <Skeleton rows={2} />
                  ) : null}
                  {links.length > 0 ? (
                    <>
                      <h4 class="card__meta">{t('travel.guide.book')}</h4>
                      <LinkCards links={links} />
                    </>
                  ) : null}
                  {mode === 'road' ? (
                    <a class="button button--secondary" href={hrefFor('map')}>
                      {t('travel.routeOnMap')}
                    </a>
                  ) : null}
                </div>
              </details>
            );
          })}
        </div>
      </section>
      <section class="section" aria-labelledby="tg-tourism">
        <h2 id="tg-tourism" class="section__title">
          {t('travel.tourism.title')}
        </h2>
        <p class="note">{t('travel.tourism.note')}</p>
        <ul class="card-list">
          {TOURISM_SPOTS.map((spot) => (
            <li key={spot.id} class="card fg-spot">
              <img src={spot.photo.src} alt="" aria-hidden="true" loading="lazy" decoding="async" />
              <h3 class="card__title">{spot.name}</h3>
              <p class="card__meta" lang={lang}>
                {spot.description[lang]}
              </p>
              <p class="stamp">
                <a href={spot.photo.page} target="_blank" rel="noopener noreferrer">
                  {t('travel.tourism.photo', {
                    artist: spot.photo.artist,
                    license: spot.photo.license,
                  })}
                </a>
              </p>
              <a
                class="button button--secondary"
                href={directionsUrl(spot)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Icon name="map" size={18} />
                <span>{t('travel.tourism.directions')}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>
      <section class="section" aria-labelledby="tg-ghats">
        <h2 id="tg-ghats" class="section__title">
          {t('travel.guide.ghats')}
        </h2>
        <p class="notice">
          <strong>{t('travel.shuttle.title')}.</strong> {t('travel.shuttle.lead')}
        </p>
        <div class="tg-list">
          {GHAT_SHUTTLES.map((ghat) => (
            <details key={ghat.id} class="card ghat-card">
              <summary class="ghat-card__summary">
                <span class="ghat-card__top">
                  <span class="link-card__icon link-card__icon--navy">
                    <Icon name="bus" />
                  </span>
                  <h3 class="card__title ghat-card__name">{ghat.name[lang]}</h3>
                </span>
                <span class="card__meta">{t('travel.guide.awaiting')}</span>
              </summary>
              <div class="ghat-card__more">
                {SHUTTLE_FIELDS.map((field) => (
                  <p key={field} class="card__meta">
                    <strong>{t(FIELD_LABEL[field])}:</strong>{' '}
                    {ghat.details[field] ?? t('travel.guide.awaiting')}
                  </p>
                ))}
              </div>
            </details>
          ))}
        </div>
      </section>
      <p class="notice notice--warn" role="note">
        <strong>{t('travel.advisory.title')}.</strong> {t('travel.advisory.text')}{' '}
        {t('travel.advisory.note')}
      </p>
      <p class="note">{t('travel.guide.note')}</p>
    </>
  );
}
