import { useSignal } from '@preact/signals';
import { hrefFor } from '../../app/router';
import { SHOW_SAMPLES } from '../../shared/flags/flags';
import { Bi } from '../../shared/ui/Bi';
import type { StayFixture } from '../../shared/data/fixtures';
import { stayResource } from '../../shared/data/resources';
import { googleDirectionsUrl, STAY_LINKS } from '../../shared/data/sourceLinks';
import { staysLiveResource, type LiveStay, type LiveStayKind } from '../../shared/data/stays';
import { useResource } from '../../shared/data/useResource';
import { formatNumber, pair, t, type MessageKey } from '../../shared/i18n/i18n';
import { mapFocus } from '../../shared/map/focusTarget';
import { savedStays, toggleSavedStay } from '../../shared/prefs/savedStays';
import { Icon } from '../../shared/ui/Icon';
import { InfoCards } from '../../shared/ui/InfoCards';
import { ChipGroup, type ChipOption } from '../../shared/ui/Chips';
import { LanguageButton } from '../../shared/ui/LanguageSheet';
import { FlipList } from '../../shared/ui/motion/FlipList';
import { RevealList } from '../../shared/ui/motion/RevealList';
import { ResourceView } from '../../shared/ui/ResourceView';
import { Skeleton, SourceStamp } from '../../shared/ui/Status';

type Filter = 'all' | 'saved' | LiveStayKind;

const FILTERS: readonly ChipOption<Filter>[] = [
  { value: 'all', label: 'action.all' },
  { value: 'hotel', label: 'stay.cat.hotel', icon: 'building' },
  { value: 'guesthouse', label: 'stay.cat.guesthouse', icon: 'home' },
  { value: 'dharmashala', label: 'stay.cat.dharmashala', icon: 'temple' },
  { value: 'govt', label: 'stay.cat.govt', icon: 'tent' },
];
const SAVED_FILTER: ChipOption<Filter> = {
  value: 'saved',
  label: 'stay.filter.saved',
  icon: 'bookmark',
};

const KIND_LABELS = {
  hotel: 'stay.cat.hotel',
  guesthouse: 'stay.cat.guesthouse',
  dharmashala: 'stay.cat.dharmashala',
  govt: 'stay.cat.govt',
} as const satisfies Record<LiveStayKind, MessageKey>;

/** Illustrations cut from the owner's Stay drawing (OQ-074), one per kind of stay. */
const ART = '/design/st';
const PICTURES = {
  hotel: 'hotel',
  guesthouse: 'hotel',
  dharmashala: 'dharmashala',
  govt: 'camp',
} as const satisfies Record<LiveStayKind, string>;

function matches(item: { readonly id: string; readonly kind: LiveStayKind }, filter: Filter) {
  if (filter === 'all') return true;
  return filter === 'saved' ? savedStays.value.includes(item.id) : item.kind === filter;
}

/**
 * Distance from the ghat is the only ranking key. Sponsored entries are labelled but never
 * moved up. Ranking criteria are disclosed on the screen ("How we rank") and need owner approval.
 */
export function rankStays(items: readonly StayFixture[], filter: Filter): readonly StayFixture[] {
  return items.filter((item) => matches(item, filter)).sort((a, b) => a.distanceKm - b.distanceKm);
}

/** Sample text is written as "[like this]"; the card already says it is sample data. */
function plain(text: string): string {
  return text.replace(/^\[(.*)\]$/, '$1').replace(/^./, (first) => first.toUpperCase());
}

function Picture({ kind }: { readonly kind: LiveStayKind }) {
  return (
    <img
      class="st-card__picture"
      src={`${ART}/${PICTURES[kind]}.webp`}
      width={245}
      height={200}
      loading="lazy"
      alt=""
    />
  );
}

function SaveButton({ id, name }: { readonly id: string; readonly name: string }) {
  const saved = savedStays.value.includes(id);
  return (
    <button
      type="button"
      class="st-save"
      aria-pressed={saved}
      aria-label={t('stay.save', { name })}
      onClick={() => {
        toggleSavedStay(id);
      }}
    >
      <Icon name="bookmark" size={24} />
    </button>
  );
}

function StayCard({ stay }: { readonly stay: StayFixture }) {
  const name = plain(stay.name);
  return (
    <li class="card st-card">
      <div class="st-card__media">
        <Picture kind={stay.kind} />
        {stay.sponsored ? <p class="sponsored-label">{t('stay.sponsored')}</p> : null}
      </div>
      <div class="st-card__body">
        <h2 class="card__title">{name}</h2>
        <p class="card__meta">
          {t(KIND_LABELS[stay.kind])} ·{' '}
          {t('stay.distanceFromGhat', { km: formatNumber(stay.distanceKm) })}
        </p>
        <p class="st-card__price">
          <Icon name={stay.kind === 'govt' ? 'tent' : 'rupee'} size={20} />
          <span>{plain(stay.priceNote)}</span>
        </p>
        <p class="card__meta">{t('stay.linkPending')}</p>
        <SourceStamp meta={stay} />
      </div>
      <SaveButton id={stay.id} name={name} />
    </li>
  );
}

/** A link out of the app, in a new tab. Nothing about the visitor is added to it. */
function OutLink({
  href,
  icon,
  children,
}: {
  readonly href: string;
  readonly icon: 'map' | 'building';
  readonly children: string;
}) {
  return (
    <a
      class="st-card__map"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      referrerpolicy="no-referrer"
    >
      <Icon name={icon} size={18} />
      <span>{children}</span>
    </a>
  );
}

function LiveStayCard({ stay }: { readonly stay: LiveStay }) {
  const km = t('stay.distanceFromGhat', { km: formatNumber(Number(stay.distanceKm.toFixed(1))) });
  const subtitle = [t(KIND_LABELS[stay.kind]), stay.area, km].filter(Boolean).join(' · ');
  return (
    <li class="card st-card" data-flip-id={stay.id}>
      <div class="st-card__media">
        <Picture kind={stay.kind} />
      </div>
      <div class="st-card__body">
        <h3 class="card__title">{stay.name}</h3>
        <p class="card__meta">{subtitle}</p>
        <p class="stamp">
          <span>{t('state.source', { source: stay.source })}</span>
        </p>
        <a
          class="st-card__map"
          href={hrefFor('map')}
          onClick={() => {
            mapFocus.value = {
              id: stay.id,
              name: stay.name,
              subtitle,
              lat: stay.lat,
              lng: stay.lng,
            };
          }}
        >
          <Icon name="map" size={18} />
          <span>{t('stay.osm.viewMap')}</span>
        </a>
        <OutLink href={googleDirectionsUrl(stay.lat, stay.lng)} icon="map">
          {t('stay.osm.directions')}
        </OutLink>
        {stay.website ? (
          <OutLink href={stay.website} icon="building">
            {t('stay.osm.website', { host: new URL(stay.website).hostname })}
          </OutLink>
        ) : null}
      </div>
      <SaveButton id={stay.id} name={stay.name} />
    </li>
  );
}

function Header() {
  return (
    <div class="sf-head st-head">
      <img class="st-head__art" src={`${ART}/head.webp`} width={523} height={130} alt="" />
      <div class="sf-head__top">
        <a class="sf-back" href={hrefFor('home')}>
          <Icon name="back" size={20} />
          <span>{t('nav.back')}</span>
        </a>
        <LanguageButton />
      </div>
      <div class="st-head__title">
        <span class="st-head__icon" aria-hidden="true">
          <Icon name="bed" size={32} />
        </span>
        <div>
          <h1 id="screen-title" tabIndex={-1}>
            {t('module.stay.title')}
          </h1>
          <p>{pair('module.stay.title').secondary ?? t('module.stay.subtitle')}</p>
        </div>
      </div>
    </div>
  );
}

export default function StayScreen() {
  const filter = useSignal<Filter>('all');
  const liveState = useResource(staysLiveResource);
  const liveStays = liveState.status === 'ready' ? liveState.data : null;
  const visibleLive: readonly LiveStay[] =
    liveStays === null
      ? []
      : liveStays
          .filter((item) => matches(item, filter.value))
          .sort((a, b) => a.distanceKm - b.distanceKm);
  // The Saved chip appears once something is bookmarked, and stays while it is selected.
  const filters =
    savedStays.value.length > 0 || filter.value === 'saved' ? [...FILTERS, SAVED_FILTER] : FILTERS;

  return (
    <>
      <Header />
      <p class="st-note">
        <Icon name="info" size={22} />
        <span>{t('stay.note')}</span>
      </p>
      {liveStays !== null || SHOW_SAMPLES ? (
        <ChipGroup
          legend="stay.filter"
          options={filters}
          selected={filter.value}
          onSelect={(value) => {
            filter.value = value;
          }}
        />
      ) : null}
      {visibleLive.length > 0 ? (
        <section class="section" aria-labelledby="stay-osm-title">
          <h2 id="stay-osm-title" class="section__title">
            <Bi k="stay.osm.heading" />
          </h2>
          <p class="note">{t('stay.osm.note')}</p>
          {visibleLive.some((stay) => stay.website) ? (
            <p class="note">{t('stay.osm.websiteNote')}</p>
          ) : null}
          <FlipList orderKey={`${filter.value}:${visibleLive.map((s) => s.id).join(',')}`}>
            {visibleLive.map((stay) => (
              <LiveStayCard key={stay.id} stay={stay} />
            ))}
          </FlipList>
        </section>
      ) : null}
      <ResourceView
        resource={stayResource}
        render={(items) => {
          const visible = rankStays(items, filter.value);
          if (visible.length === 0) {
            if (visibleLive.length > 0) return null;
            if (liveState.status === 'loading') return <Skeleton rows={3} />;
            return <p class="note">{t('state.empty')}</p>;
          }
          return (
            <RevealList key={filter.value}>
              {visible.map((stay) => (
                <StayCard key={stay.id} stay={stay} />
              ))}
            </RevealList>
          );
        }}
      />
      <p class="note">{t('stay.pictures')}</p>
      <details class="note">
        <summary>
          <Bi k="stay.rank.title" />
        </summary>
        <p>{t('stay.rank.body')}</p>
      </details>
      {/* Without a list the official links are the screen, so they start open. */}
      <details class="note" open={liveState.status !== 'loading' && liveStays === null}>
        <summary>
          <Bi k="links.stay.heading" />
        </summary>
        <InfoCards links={STAY_LINKS} />
      </details>
    </>
  );
}
