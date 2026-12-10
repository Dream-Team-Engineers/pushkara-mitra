import { useSignal } from '@preact/signals';
import { hrefFor } from '../../app/router';
import type { TravelMode } from '../../shared/data/fixtures';
import { TRAVEL_LINKS } from '../../shared/data/sourceLinks';
import { travelLiveResource } from '../../shared/data/travel';
import { useResource } from '../../shared/data/useResource';
import { locale, t, type MessageKey } from '../../shared/i18n/i18n';
import { TRAVEL_GUIDE } from '../../shared/flags/flags';
import { Icon, type IconName } from '../../shared/ui/Icon';
import { LanguageButton } from '../../shared/ui/LanguageSheet';
import { FlipList } from '../../shared/ui/motion/FlipList';
import { Skeleton } from '../../shared/ui/Status';
import { HubCard } from './HubCard';
import TravelGuide from './TravelGuide';

/** Artwork cut from the owner's Travel drawing (OQ-072). */
const ART = '/design/tv';

const MODES: readonly (readonly [TravelMode, IconName, MessageKey])[] = [
  ['train', 'train', 'travel.mode.train'],
  ['bus', 'bus', 'travel.mode.bus'],
  ['flight', 'plane', 'travel.mode.flight'],
];

const STEPS: readonly MessageKey[] = [
  'travel.reach.station',
  'travel.reach.shuttle',
  'travel.reach.walk',
];

/** Picture and button label for each entry of TRAVEL_LINKS. */
const CARDS: Readonly<Record<string, readonly [string, MessageKey]>> = {
  irctc: ['train', 'travel.book.irctc'],
  apsrtc: ['bus', 'travel.book.apsrtc'],
  'aai-rja': ['flight', 'travel.book.airport'],
  'district-pushkaralu': ['district', 'travel.book.page'],
};

function Header() {
  return (
    <div class="sf-head tv-head">
      <img class="tv-head__art" src={`${ART}/head.webp`} width={660} height={156} alt="" />
      <div class="tv-head__bar">
        <a class="sf-back" href={hrefFor('home')}>
          <Icon name="back" size={20} />
          <span>{t('nav.back')}</span>
        </a>
        <p class="sf-brand">
          <img src="/design/home/logo-mark.webp" width={280} height={166} alt="" />
          <span>{t('app.name')}</span>
        </p>
        <LanguageButton />
      </div>
      <h1 id="screen-title" tabIndex={-1}>
        {t('module.travel.title')}
      </h1>
      <p class="tv-head__sub">{t('module.travel.subtitle')}</p>
      <p class="tv-head__reach">{t('travel.reach.city')}</p>
    </div>
  );
}

/** Live stops of one kind, shown only while its button is pressed. */
function Hubs({ mode }: { readonly mode: TravelMode }) {
  const live = useResource(travelLiveResource);
  if (live.status === 'loading') return <Skeleton rows={2} />;
  const hubs = live.status === 'ready' ? (live.data ?? []).filter((hub) => hub.mode === mode) : [];
  return (
    <section class="section" aria-labelledby="tv-hubs">
      <h2 id="tv-hubs" class="section__title">
        {t('travel.hubs.heading')}
      </h2>
      {hubs.length === 0 ? (
        <p class="note">{t('travel.hubs.empty')}</p>
      ) : (
        <FlipList orderKey={hubs.map((hub) => hub.id).join(',')}>
          {hubs.map((hub) => (
            <HubCard key={hub.id} hub={hub} />
          ))}
        </FlipList>
      )}
    </section>
  );
}

/**
 * Travel screen to the owner's drawing: mode buttons, the way to the ghat and the official
 * operators. It shows no fare or timetable. Tapping a mode button lists its live stops.
 */
export function TravelDesign({ initialMode = null }: { readonly initialMode?: TravelMode | null }) {
  const mode = useSignal<TravelMode | null>(initialMode);
  const lang = locale.value;
  return (
    <div class="tv">
      <Header />
      <div class="tv-modes" role="group" aria-label={t('travel.mode.legend')}>
        {MODES.map(([id, icon, label]) => (
          <button
            key={id}
            type="button"
            class={`tv-mode tv-mode--${id}`}
            aria-pressed={mode.value === id}
            onClick={() => {
              mode.value = mode.value === id ? null : id;
            }}
          >
            <span>
              <Icon name={icon} size={26} />
              {t(label)}
            </span>
          </button>
        ))}
      </div>
      {mode.value === null ? null : <Hubs mode={mode.value} />}
      <section aria-labelledby="tv-reach">
        <h2 id="tv-reach" class="tv-heading">
          <svg viewBox="0 0 24 24" width={24} height={24} aria-hidden="true">
            <path
              d="M12 2a8 8 0 0 0-8 8c0 5.500 8 12 8 12s8-6.500 8-12a8 8 0 0 0-8-8zm0 5a3 3 0 1 1 0 6 3 3 0 0 1 0-6z"
              fill="currentColor"
              fill-rule="evenodd"
            />
          </svg>
          {t('travel.reach.title')}
        </h2>
        <div class="tv-reach">
          <img src={`${ART}/station.webp`} width={379} height={220} alt="" />
          <ol>
            {STEPS.map((step) => (
              <li key={step}>
                <b>{t(step)}:</b> {t('state.tbc')}
              </li>
            ))}
          </ol>
          <a class="tv-route" href={hrefFor('map')}>
            <Icon name="map" size={20} />
            <span>{t('travel.routeOnMap')}</span>
            <span aria-hidden="true">→</span>
          </a>
        </div>
      </section>
      <section aria-labelledby="tv-book">
        <h2 id="tv-book" class="tv-heading">
          <svg viewBox="0 0 24 24" width={24} height={24} aria-hidden="true">
            <path
              d="M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4zM14 7v2m0 2v2m0 2v2"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linejoin="round"
            />
          </svg>
          {t('links.travel.heading')}
        </h2>
        <p class="tv-note">
          <Icon name="info" size={22} />
          <span>{t('links.travel.note')}</span>
        </p>
        <ul class="tv-cards">
          {TRAVEL_LINKS.map((link) => {
            const [picture, action] = CARDS[link.id] ?? ['district', 'travel.book.page'];
            return (
              <li key={link.id} class="tv-card">
                <img src={`${ART}/${picture}.webp`} width={168} height={112} alt="" />
                <div>
                  <h3>{link.title[lang]}</h3>
                  <p>{link.note[lang]}</p>
                </div>
                <a href={link.url} target="_blank" rel="noopener noreferrer">
                  <Icon name="external" size={16} />
                  <span>{t(action)}</span>
                  <span class="visually-hidden">{t('links.opensNewTab')}</span>
                </a>
                <p class="tv-card__source">
                  <span>{t('state.source', { source: link.publisher })}</span>
                  {link.checked === null ? (
                    <span class="tv-unchecked">{t('links.ownerConfirm')}</span>
                  ) : (
                    <span class="tv-checked">
                      <Icon name="check" size={11} />
                      {t('links.checkedOn', { date: link.checked })}
                    </span>
                  )}
                </p>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

export default function TravelScreen() {
  return TRAVEL_GUIDE ? <TravelGuide /> : <TravelDesign />;
}
