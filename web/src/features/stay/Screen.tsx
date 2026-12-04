import { useSignal } from '@preact/signals';
import { hrefFor } from '../../app/router';
import { SHOW_SAMPLES } from '../../shared/flags/flags';
import { Bi } from '../../shared/ui/Bi';
import type { StayFixture } from '../../shared/data/fixtures';
import { stayResource } from '../../shared/data/resources';
import { STAY_LINKS } from '../../shared/data/sourceLinks';
import { staysLiveResource, type LiveStay, type LiveStayKind } from '../../shared/data/stays';
import { useResource } from '../../shared/data/useResource';
import { formatNumber, t, type MessageKey } from '../../shared/i18n/i18n';
import { mapFocus } from '../../shared/map/focusTarget';
import { Icon } from '../../shared/ui/Icon';
import { InfoCards } from '../../shared/ui/InfoCards';
import { ChipGroup, type ChipOption } from '../../shared/ui/Chips';
import { ScreenHeader } from '../../shared/ui/Layout';
import { CountUp } from '../../shared/ui/motion/CountUp';
import { FlipList } from '../../shared/ui/motion/FlipList';
import { RevealList } from '../../shared/ui/motion/RevealList';
import { ResourceView } from '../../shared/ui/ResourceView';
import { Skeleton, SourceStamp } from '../../shared/ui/Status';

type Filter = 'all' | LiveStayKind;

const FILTERS: readonly ChipOption<Filter>[] = [
  { value: 'all', label: 'action.all' },
  { value: 'hotel', label: 'stay.cat.hotel' },
  { value: 'guesthouse', label: 'stay.cat.guesthouse' },
  { value: 'dharmashala', label: 'stay.cat.dharmashala' },
  { value: 'govt', label: 'stay.cat.govt' },
];

const KIND_LABELS = {
  hotel: 'stay.cat.hotel',
  guesthouse: 'stay.cat.guesthouse',
  dharmashala: 'stay.cat.dharmashala',
  govt: 'stay.cat.govt',
} as const satisfies Record<LiveStayKind, MessageKey>;

/**
 * Distance from the ghat is the only ranking key. Sponsored entries are labelled but never
 * moved up. Ranking criteria are disclosed on the screen ("How we rank") and need owner approval.
 */
export function rankStays(items: readonly StayFixture[], filter: Filter): readonly StayFixture[] {
  const visible = filter === 'all' ? items : items.filter((item) => item.kind === filter);
  return [...visible].sort((a, b) => a.distanceKm - b.distanceKm);
}

function StayCard({ stay }: { readonly stay: StayFixture }) {
  return (
    <li class="card">
      {stay.sponsored ? <p class="sponsored-label">{t('home.sponsored')}</p> : null}
      <h2 class="card__title">{stay.name}</h2>
      <p class="card__meta">
        {t(KIND_LABELS[stay.kind])} ·{' '}
        {t('stay.distanceFromGhat', { km: formatNumber(stay.distanceKm) })} · {stay.priceNote}
      </p>
      <p class="card__meta">{t('stay.linkPending')}</p>
      <SourceStamp meta={stay} />
    </li>
  );
}

function LiveStayCard({ stay }: { readonly stay: LiveStay }) {
  const subtitle = `${t(KIND_LABELS[stay.kind])}${stay.area === null ? '' : ` · ${stay.area}`} · ${stay.distanceKm.toFixed(1)} km`;
  return (
    <li class="card" data-flip-id={stay.id}>
      <div class="weather__top">
        <h3 class="card__title">{stay.name}</h3>
        <span class="weather__pill">
          <CountUp value={stay.distanceKm} decimals={1} suffix=" km" />
        </span>
      </div>
      <p class="card__meta">
        {t(KIND_LABELS[stay.kind])}
        {stay.area === null ? '' : ` · ${stay.area}`}
      </p>
      <p class="stamp">
        <span>{t('state.source', { source: stay.source })}</span>
      </p>
      <a
        class="button button--secondary"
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
    </li>
  );
}

export default function StayScreen() {
  const filter = useSignal<Filter>('all');
  const liveState = useResource(staysLiveResource);
  const liveStays = liveState.status === 'ready' ? liveState.data : null;
  const visibleLive: readonly LiveStay[] =
    liveStays === null
      ? []
      : [
          ...(filter.value === 'all'
            ? liveStays
            : liveStays.filter((item) => item.kind === filter.value)),
        ].sort((a, b) => a.distanceKm - b.distanceKm);

  return (
    <>
      <ScreenHeader titleKey="module.stay.title" subtitleKey="module.stay.subtitle" />
      <p class="note">{t('stay.note')}</p>
      {liveStays !== null || SHOW_SAMPLES ? (
        <ChipGroup
          legend="stay.filter"
          options={FILTERS}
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
