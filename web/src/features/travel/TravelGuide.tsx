import { hrefFor } from '../../app/router';
import { TRAVEL_LINKS } from '../../shared/data/sourceLinks';
import { GUIDE_FACTS, GUIDE_MODES, type GuideMode } from '../../shared/data/travelGuide';
import { travelLiveResource } from '../../shared/data/travel';
import { useResource } from '../../shared/data/useResource';
import { t, type MessageKey } from '../../shared/i18n/i18n';
import { Icon, type IconName } from '../../shared/ui/Icon';
import { LinkCards } from '../../shared/ui/LinkCards';
import { FlipList } from '../../shared/ui/motion/FlipList';
import { Skeleton } from '../../shared/ui/Status';
import { HubCard } from './HubCard';

const ICON: Readonly<Record<GuideMode, IconName>> = {
  train: 'train',
  bus: 'bus',
  flight: 'plane',
  road: 'map',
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

/**
 * New Travel guide: photo hero, then one accordion per way to arrive. Each holds the sourced fact,
 * live stops from OpenStreetMap and the operator's booking link. Behind VITE_TRAVEL_GUIDE
 * (staging only); the previous screen is `LegacyTravelScreen` in Screen.tsx.
 */
export default function TravelGuide() {
  const live = useResource(travelLiveResource);
  const hubs = live.status === 'ready' ? live.data : null;
  return (
    <>
      <section class="group-hero" aria-label={t('travel.guide.title')}>
        <img
          class="group-hero__bg"
          src="/ghats/godavari-3.jpg"
          alt="Rajahmundry Godavari bridge"
          aria-hidden="true"
          decoding="async"
        />
        <div class="group-hero__shade" aria-hidden="true" />
        <div class="group-hero__content">
          <div class="group-hero__copy">
            <p class="group-hero__eyebrow">
              <Icon name="train" size={15} />
              <span>{t('module.travel.title')}</span>
            </p>
            <h2 class="group-hero__title">{t('travel.guide.title')}</h2>
            <p class="group-hero__sub">{t('travel.guide.intro')}</p>
          </div>
        </div>
      </section>
      <div class="tg-list">
        {GUIDE_MODES.map((mode, index) => {
          const facts = GUIDE_FACTS.filter((fact) => fact.mode === mode);
          const modeHubs = hubs === null ? [] : hubs.filter((hub) => hub.mode === mode);
          const links = TRAVEL_LINKS.filter((link) => BOOKING[mode].includes(link.id));
          return (
            <details key={mode} class="card ghat-card" name="travel-mode" open={index === 0}>
              <summary class="ghat-card__summary">
                <span class="ghat-card__top">
                  <span class="link-card__icon link-card__icon--saffron">
                    <Icon name={ICON[mode]} />
                  </span>
                  <h2 class="card__title ghat-card__name">{t(TITLE[mode])}</h2>
                </span>
              </summary>
              <div class="ghat-card__more">
                {facts.map((fact) => (
                  <div key={fact.textKey}>
                    <p>{t(fact.textKey)}</p>
                    {fact.chip === null ? null : <span class="weather__pill">{fact.chip}</span>}
                    <p class="stamp">
                      <a href={fact.sourceUrl} target="_blank" rel="noopener noreferrer">
                        {fact.source}
                      </a>
                      {fact.sourceUpdated === null
                        ? ` · ${fact.retrieved}`
                        : ` · ${t('travel.guide.updated', { date: fact.sourceUpdated })}`}
                    </p>
                  </div>
                ))}
                {modeHubs.length > 0 ? (
                  <>
                    <h3 class="card__meta">{t('travel.guide.live')}</h3>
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
                    <h3 class="card__meta">{t('travel.guide.book')}</h3>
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
      <p class="note">{t('travel.guide.note')}</p>
    </>
  );
}
