import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { hrefFor } from '../../app/router';
import {
  nearestAmenities,
  useLiveAmenities,
  type AmenityKind,
  type PublicAmenity,
} from '../../shared/data/amenities';
import { useLiveCrowd, type LiveCrowd } from '../../shared/data/crowd';
import type { District, Facility, GhatFixture } from '../../shared/data/fixtures';
import { loadPlaces, type Place } from '../../shared/data/places';
import { FLAGS } from '../../shared/flags/flags';
import { ConditionsExtras } from '../conditions/Screen';
import { CATEGORY_LABEL, SERVICE_LABEL } from '../partner/BusinessPartner';
import {
  publicBusinessResource,
  type PublicBusinessListing,
} from '../../shared/partners/businessClient';
import { useResource } from '../../shared/data/useResource';
import { ghatsResource } from '../../shared/data/resources';
import { mapFocus } from '../../shared/map/focusTarget';
import { Icon } from '../../shared/ui/Icon';
import {
  VolunteerDisclaimer,
  VolunteerStrip,
  VolunteerUpdatesLoader,
} from '../partners/VolunteerStrip';
import { favourites, favouritesFirst } from '../../shared/prefs/favourites';
import { GhatThumb } from '../../shared/ui/GhatThumb';
import { StarButton } from '../../shared/ui/StarButton';
import { locale, t, type MessageKey } from '../../shared/i18n/i18n';
import { ChipGroup, CrowdChip, type ChipOption } from '../../shared/ui/Chips';
import { ScreenHeader } from '../../shared/ui/Layout';
import { FlipList } from '../../shared/ui/motion/FlipList';
import { GhatsHero } from './GhatsHero';
import { ResourceView } from '../../shared/ui/ResourceView';
import { SourceStamp } from '../../shared/ui/Status';

type Filter = 'all' | 'favourites' | District;

const FILTERS: readonly ChipOption<Filter>[] = [
  { value: 'all', label: 'action.all' },
  { value: 'favourites', label: 'ghats.filter.favourites' },
  { value: 'east', label: 'ghats.district.east' },
  { value: 'west', label: 'ghats.district.west' },
  { value: 'telangana', label: 'ghats.district.telangana' },
  { value: 'other', label: 'ghats.district.other' },
];

const DISTRICT_LABELS = {
  east: 'ghats.district.east',
  west: 'ghats.district.west',
  telangana: 'ghats.district.telangana',
  other: 'ghats.district.other',
} as const satisfies Record<District, MessageKey>;

const FACILITY_LABELS = {
  water: 'facility.water',
  toilets: 'facility.toilets',
  firstAid: 'facility.firstAid',
  ramp: 'facility.ramp',
  parking: 'facility.parking',
} as const satisfies Record<Facility, MessageKey>;

export function filterGhats(
  items: readonly GhatFixture[],
  filter: Filter,
  starred: readonly string[] = [],
): readonly GhatFixture[] {
  if (filter === 'all') return items;
  if (filter === 'favourites') return items.filter((item) => starred.includes(item.id));
  return items.filter((item) => item.district === filter);
}

/** The name in the chosen language, when the data has one; English is shown beneath it. */
function localName(ghat: GhatFixture): string | null {
  if (locale.value === 'te') return ghat.nameTe;
  if (locale.value === 'hi') return ghat.nameHi;
  return null;
}

function matchPlace(ghat: GhatFixture, places: readonly Place[]): Place | undefined {
  const byId = places.find((p) => p.id === ghat.id || p.id === `ghat-${ghat.id}`);
  if (byId !== undefined) return byId;
  const needle = ghat.name
    .toLowerCase()
    .replace(/\s+ghat$/i, '')
    .trim();
  return places.find((p) => p.category === 'ghat' && p.name.toLowerCase().includes(needle));
}

const AMENITY_LABELS = {
  water: 'facility.water',
  toilets: 'facility.toilets',
  firstAid: 'facility.firstAid',
  parking: 'facility.parking',
} as const satisfies Record<AmenityKind, MessageKey>;

function GhatCard({
  ghat,
  live,
  place,
  amenities,
  partners,
}: {
  readonly ghat: GhatFixture;
  readonly live: LiveCrowd | null;
  readonly place: Place | undefined;
  readonly amenities: readonly PublicAmenity[] | null;
  readonly partners: readonly PublicBusinessListing[];
}) {
  const local = localName(ghat);
  // A fresh staff report wins; otherwise the record's own level, which is "No data" for approved ghats.
  const crowd = live?.[ghat.id] ?? ghat.crowd;
  const nearby =
    place !== undefined && amenities !== null && amenities.length > 0
      ? nearestAmenities(place.lat, place.lng, amenities)
      : [];
  // Compact by default so four or five ghats fit on a screen; tap a card for facilities, source and directions.
  return (
    <li data-flip-id={ghat.id}>
      <details class="card ghat-card">
        <summary class="ghat-card__summary">
          <span class="ghat-card__top">
            <GhatThumb ghatId={ghat.id} />
            <h2 class="card__title ghat-card__name">
              {local === null ? (
                ghat.name
              ) : (
                <span class="bi bi--stacked">
                  <span lang={locale.value}>{local}</span>
                  <span class="bi__sec" lang="en">
                    {ghat.name}
                  </span>
                </span>
              )}
            </h2>
            <span class="ghat-card__actions">
              <StarButton ghatId={ghat.id} />
              <CrowdChip level={crowd} />
            </span>
          </span>
          <span class="card__meta ghat-card__meta">
            {t(DISTRICT_LABELS[ghat.district])} · {ghat.town}
          </span>
          {FLAGS.partners ? <VolunteerStrip ghatId={ghat.id} compact /> : null}
        </summary>
        <div class="ghat-card__more">
          {ghat.facilities.length === 0 ? null : (
            <ul class="tags" aria-label={t('ghats.facilities')}>
              {ghat.facilities.map((facility) => (
                <li key={facility}>{t(FACILITY_LABELS[facility])}</li>
              ))}
            </ul>
          )}
          {nearby.length === 0 ? null : (
            <div class="ghat-card__more">
              <p class="stamp">
                <span>{t('ghats.nearbyOsm')}</span>
              </p>
              <ul class="tags" aria-label={t('ghats.nearbyOsm')}>
                {nearby.map((item) => (
                  <li key={item.kind}>
                    {t('ghats.amenityWalk', {
                      kind: t(AMENITY_LABELS[item.kind]),
                      min: item.walkMin,
                      m: item.distanceM,
                    })}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {partners.length === 0 ? null : (
            <div class="ghat-card__more">
              <p class="stamp">
                <span>{t('business.find.title')}</span>
              </p>
              <ul class="tags" aria-label={t('business.find.title')}>
                {partners.map((item) => (
                  <li key={item.id}>
                    {item.name} · {t(CATEGORY_LABEL[item.category])} ·{' '}
                    {t(SERVICE_LABEL[item.service] ?? 'business.service.other')} ·{' '}
                    {t('business.find.dates', { from: item.fromDate, to: item.toDate })}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <SourceStamp meta={ghat} />
          <a
            class="button button--secondary"
            href={hrefFor('map')}
            onClick={() => {
              if (place !== undefined) {
                mapFocus.value = {
                  id: place.id,
                  name: local ?? ghat.name,
                  subtitle: `${t(DISTRICT_LABELS[ghat.district])} · ${ghat.town}`,
                  lat: place.lat,
                  lng: place.lng,
                };
              }
            }}
          >
            <Icon name="map" size={18} />
            <span>{t('stay.osm.viewMap')}</span>
          </a>
        </div>
      </details>
    </li>
  );
}

export default function GhatsScreen() {
  const filter = useSignal<Filter>('all');
  const places = useSignal<readonly Place[]>([]);
  const live = useLiveCrowd();
  const amenities = useLiveAmenities();
  const business = useResource(publicBusinessResource);
  const partnersByGhat = new Map<string, PublicBusinessListing[]>();
  if (business.status === 'ready' && business.data !== null) {
    for (const item of business.data) {
      partnersByGhat.set(item.ghatId, [...(partnersByGhat.get(item.ghatId) ?? []), item]);
    }
  }
  useEffect(() => {
    let active = true;
    void loadPlaces().then((list) => {
      if (active) places.value = list;
    });
    return () => {
      active = false;
    };
  }, []);
  return (
    <>
      <ScreenHeader titleKey="module.ghats.title" subtitleKey="module.ghats.subtitle" />
      {FLAGS.partners ? <VolunteerUpdatesLoader /> : null}
      <ChipGroup
        legend="ghats.filter"
        options={FILTERS}
        selected={filter.value}
        onSelect={(value) => {
          filter.value = value;
        }}
      />
      <ResourceView
        resource={ghatsResource}
        render={(items) => {
          if (items.length === 0) return <p class="note">{t('state.empty')}</p>;
          return (
            <>
              <GhatsHero ghats={items} />
              {(() => {
                const visible = favouritesFirst(
                  filterGhats(items, filter.value, [...favourites.value]),
                  favourites.value,
                );
                // Samples say they are samples; approved data says what the source does not cover.
                const note = items.some((item) => item.synthetic)
                  ? 'ghats.note'
                  : 'ghats.noteVerified';
                return (
                  <>
                    {visible.length === 0 ? (
                      <p class="note">{t('state.empty')}</p>
                    ) : (
                      <FlipList
                        key={filter.value}
                        orderKey={visible.map((ghat) => ghat.id).join(',')}
                      >
                        {visible.map((ghat) => (
                          <GhatCard
                            key={ghat.id}
                            ghat={ghat}
                            live={live}
                            place={matchPlace(ghat, places.value)}
                            amenities={amenities}
                            partners={partnersByGhat.get(ghat.id) ?? []}
                          />
                        ))}
                      </FlipList>
                    )}
                    <p class="note">{t(note)}</p>
                    <p class="note">
                      {t('crowd.estimate')} {t('ghats.snanamPending')}
                    </p>
                    <p class="note">{t('ghats.photoNote')}</p>
                    {items.some((item) => item.nameTe !== null || item.nameHi !== null) ? (
                      <p class="note">{t('ghats.namesUnverified')}</p>
                    ) : null}
                    {FLAGS.partners ? <VolunteerDisclaimer /> : null}
                    <ConditionsExtras />
                  </>
                );
              })()}
            </>
          );
        }}
      />
    </>
  );
}
