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
import { ADS } from '../../shared/data/fixtures-home';
import { FLAGS, SHOW_SAMPLES } from '../../shared/flags/flags';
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
import { LanguageButton } from '../../shared/ui/LanguageSheet';
import { Marquee } from '../../shared/ui/Marquee';
import {
  VolunteerDisclaimer,
  VolunteerStrip,
  VolunteerUpdatesLoader,
} from '../partners/VolunteerStrip';
import { favourites, favouritesFirst } from '../../shared/prefs/favourites';
import { StarButton } from '../../shared/ui/StarButton';
import { locale, t, type MessageKey } from '../../shared/i18n/i18n';
import { CrowdChip } from '../../shared/ui/Chips';
import { FlipList } from '../../shared/ui/motion/FlipList';
import { ResourceView } from '../../shared/ui/ResourceView';
import { SourceStamp } from '../../shared/ui/Status';

type Filter = 'all' | 'favourites' | District;

const DISTRICTS = ['east', 'west', 'telangana', 'other'] as const;

const ART = '/design/home';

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

/** One of the four pictures in the design; illustrative, not a photo of the named ghat. */
function designPhoto(ghatId: string): number {
  let sum = 0;
  for (const char of ghatId) sum = (sum * 31 + char.charCodeAt(0)) % 9973;
  return (sum % 4) + 1;
}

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
      <details class="fg-ghat">
        <summary>
          <img
            class="fg-ghat__thumb"
            src={`/design/ghat-${String(designPhoto(ghat.id))}.webp`}
            width={84}
            height={76}
            alt=""
            aria-hidden="true"
            loading="lazy"
          />
          <span class="fg-ghat__text">
            <h2>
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
            <span class="fg-ghat__town">{ghat.town}</span>
            <span class={ghat.synthetic ? 'fg-badge fg-badge--wait' : 'fg-badge'}>
              {ghat.synthetic ? null : <Icon name="check" size={11} />}
              {t(ghat.synthetic ? 'fg.inProgress' : 'fg.verified')}
            </span>
            <span class="ghat-card__actions">
              <CrowdChip level={crowd} />
            </span>
            {FLAGS.partners ? <VolunteerStrip ghatId={ghat.id} compact /> : null}
          </span>
          <span class="fg-ghat__go">
            <StarButton ghatId={ghat.id} />
            <Icon name="next" size={18} />
          </span>
        </summary>
        <div class="fg-ghat__more">
          <span class="card__meta">
            {t(DISTRICT_LABELS[ghat.district])} · {ghat.town}
          </span>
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
  const places = useSignal<readonly Place[]>([]);
  const show = useSignal<'all' | 'favourites'>('all');
  const district = useSignal<'all' | District>('all');
  const verifiedOnly = useSignal(false);
  const query = useSignal('');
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
      <div class="fg-gh-top">
        <a class="fg-round" href={hrefFor('home')} aria-label={t('nav.back')}>
          <Icon name="back" size={20} />
        </a>
        <p class="fg-brand">
          <img src={`${ART}/logo-mark.webp`} width={280} height={166} alt="" />
          <span>{t('app.name')}</span>
        </p>
        <div class="fg-gh-top__tools">
          <button
            type="button"
            class="fg-round"
            aria-label={t('fg.search')}
            onClick={() => {
              document.getElementById('ghat-search')?.focus();
            }}
          >
            <Icon name="search" size={20} />
          </button>
          <LanguageButton />
        </div>
      </div>
      <header class="fg-gh-head">
        <img class="fg-gh-head__art" src={`${ART}/hero.webp`} width={1400} height={462} alt="" />
        <h1 id="screen-title" tabIndex={-1}>
          {t('module.ghats.title')}
        </h1>
        <p class="fg-gh-head__sub">{t('fg.ghats.explore')}</p>
        <span class="fg-gh-head__lotus" aria-hidden="true">
          <img src={`${ART}/lotus.webp`} width={28} height={28} alt="" />
        </span>
      </header>
      {SHOW_SAMPLES ? (
        <Marquee tone="ad" badge={t('home.sponsored')} label={t('home.sponsored')} items={ADS} />
      ) : null}
      {FLAGS.partners ? <VolunteerUpdatesLoader /> : null}
      <ResourceView
        resource={ghatsResource}
        render={(items) => {
          if (items.length === 0) return <p class="note">{t('state.empty')}</p>;
          const needle = query.value.trim().toLowerCase();
          const visible = favouritesFirst(
            filterGhats(
              items,
              show.value === 'favourites' ? 'favourites' : district.value,
              favourites.value,
            ).filter(
              (item) =>
                (!verifiedOnly.value || !item.synthetic) &&
                (needle === '' ||
                  `${item.name} ${item.town} ${item.nameTe ?? ''} ${item.nameHi ?? ''}`
                    .toLowerCase()
                    .includes(needle)),
            ),
            favourites.value,
          );
          // Samples say they are samples; approved data says what the source does not cover.
          const note = items.some((item) => item.synthetic) ? 'ghats.note' : 'ghats.noteVerified';
          return (
            <>
              <div class="fg-gh-pills">
                <button
                  type="button"
                  aria-pressed={show.value === 'all'}
                  onClick={() => {
                    show.value = 'all';
                  }}
                >
                  <Icon name="layers" size={22} />
                  <span>{t('fg.ghats.allShort')}</span>
                  <b>{items.length}</b>
                </button>
                <button
                  type="button"
                  aria-pressed={show.value === 'favourites'}
                  onClick={() => {
                    show.value = 'favourites';
                  }}
                >
                  <Icon name="star" size={22} />
                  <span>{t('ghats.filter.favourites')}</span>
                  <b>{favourites.value.length}</b>
                </button>
              </div>
              <div class="fg-gh-selects">
                <label class="fg-gh-select">
                  <Icon name="pin" size={18} />
                  <select
                    aria-label={t('ghats.filter')}
                    value={district.value}
                    onChange={(event) => {
                      district.value = event.currentTarget.value as 'all' | District;
                      show.value = 'all';
                    }}
                  >
                    <option value="all">{t('fg.ghats.allDistricts')}</option>
                    {DISTRICTS.map((option) => (
                      <option key={option} value={option}>
                        {t(DISTRICT_LABELS[option])}
                      </option>
                    ))}
                  </select>
                </label>
                <label class="fg-gh-select">
                  <Icon name="check" size={18} />
                  <select
                    aria-label={t('fg.ghats.verifiedFilter')}
                    value={verifiedOnly.value ? 'verified' : 'all'}
                    onChange={(event) => {
                      verifiedOnly.value = event.currentTarget.value === 'verified';
                    }}
                  >
                    <option value="all">{t('fg.ghats.allShort')}</option>
                    <option value="verified">
                      {t('fg.ghats.verified', {
                        n: items.filter((item) => !item.synthetic).length,
                      })}
                    </option>
                  </select>
                </label>
              </div>
              <div class="fg-gh-searchrow">
                <label class="fg-gh-search">
                  <Icon name="search" size={20} />
                  <input
                    id="ghat-search"
                    type="search"
                    placeholder={t('fg.ghats.searchPlaceholder')}
                    aria-label={t('fg.search')}
                    value={query.value}
                    onInput={(event) => {
                      query.value = event.currentTarget.value;
                    }}
                  />
                </label>
                <a class="fg-gh-mapbtn" href={hrefFor('map')}>
                  <Icon name="map" size={20} />
                  <span>{t('nav.map')}</span>
                </a>
              </div>
              <p class="fg-gh-count">
                {t('fg.ghats.showing', { shown: visible.length, total: items.length })}
              </p>
              {visible.length === 0 ? (
                <p class="note">{t('state.empty')}</p>
              ) : (
                <FlipList
                  class="fg-ghats fg-gh-list"
                  key={`${show.value}-${district.value}`}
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
              <div class="fg-gh-info">
                <Icon name="info" size={26} />
                <ul>
                  <li>{t(note)}</li>
                  <li>
                    {t('crowd.estimate')}. {t('ghats.snanamPending')}.
                  </li>
                  <li>{t('ghats.photoNote')}</li>
                  {items.some((item) => item.nameTe !== null || item.nameHi !== null) ? (
                    <li>{t('ghats.namesUnverified')}</li>
                  ) : null}
                </ul>
              </div>
              {FLAGS.partners ? <VolunteerDisclaimer /> : null}
              <ConditionsExtras />
              <a class="fg-gh-mapfab" href={hrefFor('map')}>
                <Icon name="map" size={22} />
                <span>{t('fg.ghats.mapView')}</span>
              </a>
            </>
          );
        }}
      />
    </>
  );
}
