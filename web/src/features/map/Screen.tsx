import { useSignal } from '@preact/signals';
import type { ComponentType } from 'preact';
import { useEffect } from 'preact/hooks';
import { hrefFor } from '../../app/router';
import { tilesAvailable } from '../../shared/data/mapArchive';
import {
  loadPlaces,
  PLACE_CATEGORIES,
  type Place,
  type PlaceCategory,
  type TransportMode,
} from '../../shared/data/places';
import {
  osmPointUrl,
  googleDirectionsUrl,
  googleSearchUrl,
  osmSearchUrl,
} from '../../shared/data/sourceLinks';
import { user } from '../../shared/auth/google';
import {
  connectLive,
  disconnectLive,
  liveMembers,
  loadGroup,
  mergeMembers,
  roster,
  sharing,
  type GroupMember,
} from '../../shared/group/groupClient';
import {
  mapPeople,
  MemberAvatar,
  memberLabel,
  memberLine,
  ordered,
  ShareControl,
} from '../group/members';
import { FLAGS, SHOW_SAMPLES } from '../../shared/flags/flags';
import { locale, t, type MessageKey } from '../../shared/i18n/i18n';
import { offlineMapStatus, saveOfflineMap } from '../../shared/pwa/offlineMap';
import {
  deviceLocation,
  startDeviceLocation,
  stopDeviceLocation,
  type LocationFailure,
} from '../../shared/location/deviceLocation';
import { Bi } from '../../shared/ui/Bi';
import { mapFocus } from '../../shared/map/focusTarget';
import { favourites, toggleFavourite } from '../../shared/prefs/favourites';
import { Icon } from '../../shared/ui/Icon';
import { Fold } from '../../shared/ui/Fold';
import { TopBar } from '../../shared/ui/Layout';
import { Spinner } from '../../shared/ui/Status';
import { theme } from '../../shared/ui/theme';
import type { LiveMapProps } from './LiveMap';
import { flavorFor, MAP_BOUNDS } from './mapStyle';
import { PLACE_ICON, placeIcon } from './placeIcons';

/**
 * Maps. The base map is public: when the regional archive is on this site (/maps/godavari.pmtiles)
 * the real map loads on demand; otherwise a schematic drawing stands in. With My Group on (flag
 * `myGroup`), the person's own group members who share are drawn as named pins and listed below
 * (ADR 0017 item 4, amended 2026-11-26); positions come only from the in-memory live room. Showing the device's own position needs the
 * `geolocation` flag (staging build only until legal review) and an explicit tap; the position is
 * never sent or stored, and without it the map still works.
 */
const FAILURE_TEXT = {
  denied: 'map.locate.denied',
  unavailable: 'map.locate.unavailable',
  timeout: 'map.locate.timeout',
  unsupported: 'map.locate.unsupported',
} as const satisfies Record<LocationFailure, MessageKey>;

/** `main` is the opening view: every ghat and a few well-known places. */
type Filter = 'main' | 'all' | PlaceCategory;
/** Shown with the ghats when the map opens (ids in places.json). */
const LANDMARKS: readonly string[] = [
  'node/13335596115', // Sri Uma Kotilingeswara Swamy Temple
  'node/3076341723', // District Hospital
  'node/9919080235', // Devi Chowk
  'node/12251992103', // Sai Baba Temple
];
/** The map opens on the Rajamahendravaram bank, around Pushkar Ghat. */
const START = { lat: 17.004, lng: 81.762, zoom: 13 } as const;
const PAGE = 20;
const CATEGORY_KEY = {
  ghat: 'map.cat.ghat',
  temple: 'map.cat.temple',
  hospital: 'map.cat.hospital',
  food: 'map.cat.food',
  stay: 'map.cat.stay',
  transport: 'map.cat.transport',
} as const satisfies Record<PlaceCategory, MessageKey>;
const MODE_KEY = {
  rail: 'map.mode.rail',
  air: 'map.mode.air',
  bus: 'map.mode.bus',
} as const satisfies Record<TransportMode, MessageKey>;

/** What kind of place this is, in words: "Railway station" for a travel place, else its category. */
function kindLabel(place: Pick<Place, 'category' | 'mode'>): string {
  return t(place.mode === undefined ? CATEGORY_KEY[place.category] : MODE_KEY[place.mode]);
}

/** The first view, from the address: `#/map?show=transport` opens on that kind of place. */
export function filterFromHash(hash: string): Filter {
  const query = hash.split('?')[1] ?? '';
  const show = new URLSearchParams(query).get('show');
  return PLACE_CATEGORIES.find((category) => category === show) ?? 'main';
}

function placeName(place: Place): string {
  if (locale.value === 'te') return place.nameTe ?? place.name;
  if (locale.value === 'hi') return place.nameHi ?? place.name;
  return place.name;
}

/** True when the place lies inside the area covered by the map archive. */
function onMap(place: Place): boolean {
  const [west, south, east, north] = MAP_BOUNDS;
  return place.lng >= west && place.lng <= east && place.lat >= south && place.lat <= north;
}

function pinLabel(place: Place): string {
  return `${placeName(place)}, ${kindLabel(place)}`;
}

/** Straight-line distance in km. Computed on this phone only, from a position that is never stored. */
function distanceKm(
  from: { readonly lat: number; readonly lng: number },
  to: { readonly lat: number; readonly lng: number },
): number {
  const rad = Math.PI / 180;
  const dLat = (to.lat - from.lat) * rad;
  const dLng = (to.lng - from.lng) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(from.lat * rad) * Math.cos(to.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

/** One tile per kind of place, with its count. Pressing the pressed tile restores the first view. */
function CategoryTiles({
  filter,
  places,
  onChange,
}: {
  readonly filter: Filter;
  readonly places: readonly Place[];
  readonly onChange: (next: Filter) => void;
}) {
  return (
    <div class="map-tiles" role="group" aria-label={t('map.places.filter')}>
      {PLACE_CATEGORIES.map((category) => {
        // The first view is mostly ghats, so the Ghats tile stands for it.
        const on = filter === category || (filter === 'main' && category === 'ghat');
        return (
          <button
            key={category}
            type="button"
            class={`map-tile map-tile--${category}`}
            aria-pressed={on}
            onClick={() => {
              onChange(filter === category ? 'main' : category);
            }}
          >
            <Icon name={PLACE_ICON[category]} size={24} />
            <span>{t(CATEGORY_KEY[category])}</span>
            <span>({places.filter((place) => place.category === category).length})</span>
          </button>
        );
      })}
    </div>
  );
}

function PlaceList({
  places,
  selectedId,
  from,
  onSelect,
}: {
  readonly places: readonly Place[];
  readonly selectedId: string | null;
  readonly from: { readonly lat: number; readonly lng: number } | null;
  readonly onSelect: (id: string) => void;
}) {
  const shown = useSignal(PAGE);
  const sorted = [...places]
    .map((place) => ({ place, km: from === null ? null : distanceKm(from, place) }))
    .sort((a, b) =>
      a.km !== null && b.km !== null ? a.km - b.km : a.place.name.localeCompare(b.place.name),
    );
  return (
    <div class="sheet-body">
      {sorted.length === 0 ? <p class="note">{t('map.places.empty')}</p> : null}
      <ul class="card-list card-list--flush">
        {sorted.slice(0, shown.value).map(({ place, km }) => (
          <li
            key={place.id}
            class={place.id === selectedId ? 'card place-card is-selected' : 'card place-card'}
          >
            <span class={`map-pin map-pin--${place.category} map-pin--legend`} aria-hidden="true">
              <Icon name={placeIcon(place)} size={16} />
            </span>
            <div class="place-card__text">
              <p class="card__title">{placeName(place)}</p>
              <p class="card__meta">
                {kindLabel(place)}
                {place.area === undefined ? '' : ' · ' + place.area}
                {km === null ? '' : ' · ' + t('map.places.away', { km: km.toFixed(1) })}
              </p>
              {place.approx === true ? <p class="card__meta">{t('map.places.approx')}</p> : null}
            </div>
            {onMap(place) ? (
              <button
                type="button"
                class="button button--secondary place-card__show"
                onClick={() => {
                  onSelect(place.id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              >
                {t('map.places.show')}
              </button>
            ) : (
              <a
                class="button button--secondary place-card__show"
                href={osmPointUrl(place.lat, place.lng)}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t('map.places.outside')}
              </a>
            )}
          </li>
        ))}
      </ul>
      {sorted.length > shown.value ? (
        <div class="actions">
          <button
            type="button"
            class="button button--secondary"
            onClick={() => {
              shown.value += PAGE;
            }}
          >
            {t('map.places.more')}
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** What to say about the device position just now; null when it has not been asked for. */
function locateText(outside: boolean): string | null {
  const state = deviceLocation.value;
  if (state.status === 'asking') return t('map.locate.asking');
  if (state.status === 'off') return t(FAILURE_TEXT[state.reason]);
  if (state.status !== 'on') return null;
  return outside
    ? t('map.locate.outside')
    : t('map.locate.on', { m: Math.round(state.position.accuracyM) });
}

function LocateControl({ outside }: { readonly outside: boolean }) {
  return (
    <section class="locate" aria-label={t('map.locate.start')}>
      <p class="note note--flush" role="status">
        {locateText(outside)}
      </p>
      <p class="note note--flush">{t('map.locate.privacy')}</p>
    </section>
  );
}

/**
 * "Save map for offline use": shown only where a service worker is active. The worker stores the
 * map files on this phone; nothing is sent about the person.
 */
function OfflineMapControl() {
  const state = useSignal<'hidden' | 'idle' | 'saving' | 'saved' | 'failed'>('hidden');
  useEffect(() => {
    const mounted = { current: true };
    void offlineMapStatus().then((ready) => {
      if (mounted.current && ready !== null) state.value = ready ? 'saved' : 'idle';
    });
    return () => {
      mounted.current = false;
    };
  }, []);
  if (state.value === 'hidden') return null;
  return (
    <section class="locate" aria-labelledby="offline-map-title">
      <h2 id="offline-map-title" class="card__title">
        {t('map.offline.title')}
      </h2>
      <p class="note note--flush" role="status">
        {state.value === 'saving'
          ? t('map.offline.saving')
          : state.value === 'saved'
            ? t('map.offline.saved')
            : state.value === 'failed'
              ? t('map.offline.failed')
              : null}
      </p>
      {state.value === 'saved' ? null : (
        <div class="actions">
          <button
            type="button"
            class="button button--secondary"
            disabled={state.value === 'saving'}
            onClick={() => {
              state.value = 'saving';
              void saveOfflineMap().then((ok) => {
                state.value = ok === true ? 'saved' : 'failed';
              });
            }}
          >
            {t('map.offline.save')}
          </button>
        </div>
      )}
      <p class="note note--flush">{t('map.offline.note')}</p>
    </section>
  );
}

/** The round button on the map: show or stop showing my own position. */
function LocateFab() {
  const state = deviceLocation.value;
  const on = state.status === 'on' || state.status === 'asking';
  return (
    <button
      type="button"
      class={on ? 'map-fab is-on' : 'map-fab'}
      aria-pressed={on}
      aria-label={on ? t('map.locate.stop') : t('map.locate.start')}
      onClick={() => {
        if (on) stopDeviceLocation();
        else startDeviceLocation();
      }}
    >
      <Icon name="navigate" size={24} />
    </button>
  );
}

/**
 * "Places on the map": the kinds of place, the warning that none is checked, and the full list behind
 * the count. It is a normal button and region, so it works with a keyboard and a screen reader.
 */
function MapSheet({
  places,
  all,
  filter,
  onFilter,
  selectedId,
  from,
  onSelect,
}: {
  readonly places: readonly Place[];
  readonly all: readonly Place[];
  readonly filter: Filter;
  readonly onFilter: (next: Filter) => void;
  readonly selectedId: string | null;
  readonly from: { readonly lat: number; readonly lng: number } | null;
  readonly onSelect: (id: string) => void;
}) {
  const open = useSignal(false);
  return (
    <section
      class={open.value ? 'map-sheet map-panel is-open' : 'map-sheet map-panel'}
      aria-labelledby="places-title"
    >
      <button
        type="button"
        class="map-sheet__handle"
        aria-expanded={open.value}
        aria-controls="map-sheet-body"
        onClick={() => {
          open.value = !open.value;
        }}
      >
        <span class="map-panel__icon">
          <Icon name="pin" size={22} />
        </span>
        <span id="places-title" class="map-sheet__title">
          {t('map.places.title')}
        </span>
        <span class="map-panel__count">{t('map.places.count', { n: places.length })}</span>
        <Icon name="chevron" size={18} />
      </button>
      <CategoryTiles filter={filter} places={all} onChange={onFilter} />
      <p class="map-panel__warn">
        <Icon name="info" size={20} />
        <span>{t('map.places.unverified')}</span>
      </p>
      <div id="map-sheet-body" hidden={!open.value}>
        <PlaceList
          places={places}
          selectedId={selectedId}
          from={from}
          onSelect={(id) => {
            onSelect(id);
            open.value = false;
          }}
        />
      </div>
    </section>
  );
}

/** "Group & Location": who is in the group, whether my position is shared, and a way to manage it. */
function GroupCard({
  state,
  members,
  onlyGroup,
  onOnlyGroup,
}: {
  readonly state: MapGroupState;
  readonly members: readonly GroupMember[];
  readonly onlyGroup: boolean;
  readonly onOnlyGroup: (next: boolean) => void;
}) {
  const more = members.length - 3;
  return (
    <section class="map-panel" aria-labelledby="map-group-title">
      <h2 id="map-group-title" class="map-panel__title">
        <span class="map-panel__icon">
          <Icon name="group" size={22} />
        </span>
        {t('fg.map.groupTitle')}
      </h2>
      {state === 'in' ? (
        <>
          <div class="map-panel__row">
            <span class="map-panel__faces">
              {members.slice(0, 3).map((member) => (
                <MemberAvatar key={member.id} member={member} />
              ))}
              {more > 0 ? <span class="map-panel__more">+{more}</span> : null}
            </span>
            <label class="map-panel__only">
              <input
                type="checkbox"
                checked={onlyGroup}
                onChange={(event) => {
                  onOnlyGroup(event.currentTarget.checked);
                }}
              />
              <span>{t('map.onlyGroup')}</span>
            </label>
          </div>
          <p class={sharing.value ? 'state-line is-on' : 'state-line'} role="status">
            <span class="state-line__dot" aria-hidden="true" />
            {t(sharing.value ? 'group.live.sharingOn' : 'map.sharing.off')}
          </p>
        </>
      ) : state === 'signin' ? (
        <p class="note note--flush">
          {t('map.group.signin')} <a href={hrefFor('profile')}>{t('fg.nav.profile')}</a>
        </p>
      ) : state === 'none' ? (
        <p class="note note--flush">{t('map.group.none')}</p>
      ) : null}
      <a class="map-panel__manage" href={hrefFor('group')}>
        <Icon name="settings" size={18} />
        {t('map.manage')}
      </a>
    </section>
  );
}

/**
 * The picture on the place card. There are no photos of the individual places, so it is an
 * illustration of the kind of place: a temple drawing, a symbol for hospitals, food, stays and
 * travel places (a train, plane or bus), else the river.
 */
function PlacePicture({ place }: { readonly place: Place | undefined }) {
  const category = place?.category;
  if (
    place !== undefined &&
    (category === 'hospital' ||
      category === 'food' ||
      category === 'stay' ||
      category === 'transport')
  ) {
    return (
      <span class={`fg-place__symbol fg-place__symbol--${place.category}`} aria-hidden="true">
        <Icon name={placeIcon(place)} size={36} />
      </span>
    );
  }
  const src = category === 'temple' ? '/design/map-temple.webp' : '/design/map-card.webp';
  return (
    <img class={`fg-place__pic--${category ?? 'ghat'}`} src={src} width={92} height={76} alt="" />
  );
}

/** Bookmarks a ghat. The id is kept on this device only (preferences.ts). */
function SaveButton({ id }: { readonly id: string }) {
  const on = favourites.value.includes(id);
  return (
    <button
      type="button"
      class={on ? 'fg-place__save is-on' : 'fg-place__save'}
      aria-pressed={on}
      aria-label={t(on ? 'fav.remove' : 'fav.add')}
      onClick={() => {
        toggleFavourite(id);
      }}
    >
      <Icon name="bookmark" size={22} />
    </button>
  );
}

/** Shown when the live map cannot load (no tiles, or the map code failed). No sample drawing. */
export function MapUnavailable({ onRetry }: { readonly onRetry: () => void }) {
  return (
    <div class="notice notice--warn" role="alert">
      <p>{t('map.unavailable')}</p>
      <button type="button" class="button button--secondary" onClick={onRetry}>
        {t('state.retry')}
      </button>
    </div>
  );
}

type MapGroupState = 'off' | 'loading' | 'signin' | 'none' | 'unavailable' | 'in';

/**
 * My Group on the Map tab (owner request 2026-11-26, ADR 0017 item 4 amended): while this screen is
 * open and the person is in a group, the app joins the group's live room, exactly as the Group screen
 * does. Members who share appear as named pins; everyone is listed. Memory only, left on close.
 */
function useMapGroup(): {
  readonly state: MapGroupState;
  readonly members: readonly GroupMember[];
} {
  const state = useSignal<MapGroupState>(FLAGS.myGroup ? 'loading' : 'off');
  const groupId = useSignal<string | null>(null);
  const signedIn = user.value !== null;

  useEffect(() => {
    if (!FLAGS.myGroup) return undefined;
    if (!signedIn) {
      state.value = 'signin';
      return undefined;
    }
    const mounted = { current: true };
    loadGroup()
      .then((load) => {
        if (!mounted.current) return;
        if (load.status === 'in') {
          groupId.value = load.group.id;
          state.value = 'in';
        } else {
          state.value = load.status;
        }
      })
      .catch(() => {
        if (mounted.current) state.value = 'unavailable';
      });
    return () => {
      mounted.current = false;
    };
  }, [signedIn]);

  const id = groupId.value;
  useEffect(() => {
    if (id === null) return undefined;
    connectLive(id);
    return () => {
      disconnectLive();
    };
  }, [id]);

  const members =
    state.value === 'in' ? ordered(mergeMembers(roster.value, liveMembers.value)) : [];
  return { state: state.value, members };
}

/** The group's members under the map: name, online or sharing, distance; and the share switch. */
function GroupOnMap({
  state,
  members,
}: {
  readonly state: MapGroupState;
  readonly members: readonly GroupMember[];
}) {
  if (state === 'off' || state === 'loading' || state === 'unavailable') return null;
  const me = members.find((member) => member.you);
  const anyoneSharing = members.some((member) => member.pos !== null);
  return (
    <section class="section group-map-section" aria-labelledby="map-members-title">
      <h2 id="map-members-title" class="section__title">
        <Bi k="map.group.title" />
      </h2>
      {state === 'signin' ? (
        <p class="note">
          {t('map.group.signin')} <a href={hrefFor('profile')}>{t('fg.nav.profile')}</a>
        </p>
      ) : state === 'none' ? (
        <p class="note">
          {t('map.group.none')} <a href={hrefFor('group')}>{t('module.group.title')}</a>
        </p>
      ) : (
        <>
          <ul class="member-list">
            {members.map((member) => (
              <li
                key={member.id}
                class={member.online ? 'member-row' : 'member-row member-row--offline'}
              >
                <MemberAvatar member={member} />
                <div class="member-row__body">
                  <p class="member-row__name">
                    {memberLabel(member)}
                    {member.role === 'owner' ? (
                      <span class="role-badge role-badge--leader">
                        {t('group.live.roleLeader')}
                      </span>
                    ) : null}
                  </p>
                  <p class="member-row__meta">{memberLine(member, me)}</p>
                </div>
              </li>
            ))}
          </ul>
          {anyoneSharing ? null : <p class="note">{t('map.group.noneSharing')}</p>}
          {FLAGS.geolocation ? <ShareControl id="map-share" /> : null}
        </>
      )}
    </section>
  );
}

/** Names beside the pins drop the honorifics; the card and the list keep the full name. */
const shortName = (name: string): string =>
  name.replace(/\b(Sri|Sree|Shri|Uma|Swamy|Swami)\b\s*/g, '').trim();

export default function MapScreen() {
  const onlyGroup = useSignal(false);
  // The map opens filling the screen; the places list and group card are one tap away.
  const full = useSignal(true);
  const centreOn = useSignal<{ lat: number; lng: number } | null>(null);
  const group = useMapGroup();
  const people = mapPeople(group.members);
  const live = useSignal<ComponentType<LiveMapProps> | null>(null);
  // 'pending' until we know whether the real map can load, so the schematic sample is not flashed first.
  const phase = useSignal<'pending' | 'fallback'>('pending');
  const attempt = useSignal(0);
  const outside = useSignal(false);
  const places = useSignal<readonly Place[]>([]);
  const filter = useSignal<Filter>(
    typeof window === 'undefined' ? 'main' : filterFromHash(window.location.hash),
  );
  const selectedId = useSignal<string | null>(null);

  useEffect(() => {
    const mounted = { current: true };
    const isMounted = (): boolean => mounted.current;
    void loadPlaces().then((list) => {
      if (isMounted()) places.value = list;
    });
    void tilesAvailable().then(async (ok) => {
      if (!isMounted()) return;
      if (!ok) {
        phase.value = 'fallback';
        return;
      }
      try {
        const module = await import('./LiveMap');
        if (isMounted()) live.value = module.LiveMap;
      } catch {
        // The schematic is shown; the map is an enhancement.
        if (isMounted()) phase.value = 'fallback';
      }
    });
    return () => {
      mounted.current = false;
      // Leaving the screen forgets the position and stops following the device.
      stopDeviceLocation();
    };
  }, [attempt.value]);

  const position = deviceLocation.value.status === 'on' ? deviceLocation.value.position : null;
  const focused = mapFocus.value;
  const LiveMap = live.value;
  const visible = places.value.filter((place) =>
    filter.value === 'all'
      ? true
      : filter.value === 'main'
        ? place.category === 'ghat' || LANDMARKS.includes(place.id)
        : place.category === filter.value,
  );

  // "Only my group" clears the places so that only members' pins are left.
  const visibleOnMap = onlyGroup.value && group.state === 'in' ? [] : visible.filter(onMap);
  const showFilter = (next: Filter): void => {
    filter.value = next;
    selectedId.value = null;
  };

  // One card over the map: a place sent from another screen, else the tapped pin, else Pushkar Ghat.
  const ghats = places.value.filter((place) => place.category === 'ghat' && onMap(place));
  const shown =
    places.value.find((place) => place.id === selectedId.value) ??
    ghats.find((place) => place.name.startsWith('Pushkar')) ??
    ghats[0];
  const from = position !== null && !outside.value ? position : null;
  const target = focused ?? shown;
  const card =
    target === undefined
      ? null
      : {
          name: focused?.name ?? placeName(target as Place),
          subtitle:
            from !== null
              ? t('map.places.away', { km: distanceKm(from, target).toFixed(1) })
              : (focused?.subtitle ?? (target as Place).area ?? kindLabel(target as Place)),
          lat: target.lat,
          lng: target.lng,
        };
  const select = (id: string): void => {
    mapFocus.value = null;
    selectedId.value = id;
  };

  return (
    <>
      <TopBar title={t('fg.map.title')}>
        <button
          type="button"
          class="fg-icon-button"
          aria-label={t('fg.map.layers')}
          aria-pressed={filter.value === 'all'}
          onClick={() => {
            showFilter(filter.value === 'all' ? 'main' : 'all');
          }}
        >
          <Icon name="layers" size={22} />
        </button>
      </TopBar>
      {LiveMap === null ? (
        <div class={phase.value === 'pending' ? 'map-pending' : undefined}>
          {phase.value === 'pending' ? (
            <div class="map-skeleton" aria-hidden="true">
              <Spinner />
            </div>
          ) : (
            <MapUnavailable
              onRetry={() => {
                phase.value = 'pending';
                attempt.value += 1;
              }}
            />
          )}
        </div>
      ) : (
        <>
          <div class={full.value ? 'map-stage is-full' : 'map-stage'}>
            <LiveMap
              flavor={flavorFor(theme.value)}
              position={position}
              places={visibleOnMap}
              placeLabel={pinLabel}
              selectedId={selectedId.value}
              onSelect={select}
              start={START}
              highlightId={focused === null ? (shown?.id ?? null) : null}
              pinText={(place) => ({
                text: shortName(placeName(place)),
                key: place.category === 'ghat' || LANDMARKS.includes(place.id),
              })}
              northLabel={t('fg.map.north')}
              full={full.value}
              centreOn={centreOn.value}
              onOutside={(value) => {
                outside.value = value;
              }}
              people={people}
              focus={focused}
            />
            {FLAGS.myGroup ? (
              <a class="map-group" href={hrefFor('group')}>
                <Icon name="group" size={22} />
                <span>
                  <strong>{t('module.group.title')}</strong>
                  {group.state === 'in' ? (
                    <small>
                      {t('group.live.online', {
                        n: group.members.filter((member) => member.online).length,
                      })}
                    </small>
                  ) : null}
                </span>
                <Icon name="next" size={16} />
              </a>
            ) : null}
            {full.value && FLAGS.geolocation && locateText(outside.value) !== null ? (
              <p class="map-locate-note" role="status">
                {locateText(outside.value)}
              </p>
            ) : null}
            <div class="map-fabs">
              <button
                type="button"
                class="map-fab"
                aria-label={t(full.value ? 'fg.map.exitFull' : 'fg.map.full')}
                aria-pressed={full.value}
                onClick={() => {
                  full.value = !full.value;
                }}
              >
                <Icon name={full.value ? 'shrink' : 'expand'} size={22} />
              </button>
              {FLAGS.geolocation ? (
                <LocateFab />
              ) : card === null ? null : (
                <button
                  type="button"
                  class="map-fab"
                  aria-label={t('fg.map.centre')}
                  onClick={() => {
                    centreOn.value = { lat: card.lat, lng: card.lng };
                  }}
                >
                  <Icon name="navigate" size={24} />
                </button>
              )}
            </div>
          </div>
          <div class="map-drawer" aria-hidden="true" />
          {card === null ? null : (
            <section class="fg-card fg-place" aria-label={card.name}>
              <PlacePicture place={focused === null ? shown : undefined} />
              <div class="fg-place__text">
                <h2>{card.name}</h2>
                <p>
                  <Icon name="pin" size={15} />
                  {card.subtitle}
                </p>
              </div>
              {focused === null && shown?.category === 'ghat' ? <SaveButton id={shown.id} /> : null}
              <div class="fg-place__foot">
                {/* Places come from OpenStreetMap and the organisers have not checked them. */}
                {focused === null ? (
                  <span class="fg-place__badge">{t('fg.map.unverified')}</span>
                ) : null}
                <a
                  class="fg-button"
                  href={googleDirectionsUrl(card.lat, card.lng)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Icon name="external" size={18} />
                  {t('fg.map.directions')} ↗
                  <span class="visually-hidden">{t('links.opensNewTab')}</span>
                </a>
              </div>
            </section>
          )}
          {places.value.length > 0 ? (
            <MapSheet
              places={visible}
              all={places.value}
              filter={filter.value}
              onFilter={showFilter}
              selectedId={selectedId.value}
              from={from}
              onSelect={select}
            />
          ) : null}
        </>
      )}
      <Fold icon="layers" label={t('fg.fold.map')} open>
        {FLAGS.geolocation ? <LocateControl outside={outside.value} /> : null}
        <OfflineMapControl />
        <a
          class="card link-card"
          href={osmSearchUrl('Rajahmundry, Andhra Pradesh')}
          target="_blank"
          rel="noopener noreferrer"
        >
          <span class="link-card__icon">
            <Icon name="map" />
          </span>
          <span class="link-card__body">
            <span class="card__title">{t('map.openOsm')}</span>
            <span class="card__meta">{t('map.osmNote')}</span>
          </span>
          <span class="link-card__go">
            <Icon name="external" size={20} />
            <span class="visually-hidden">{t('links.opensNewTab')}</span>
          </span>
        </a>
        <a
          class="card link-card"
          href={googleSearchUrl('Rajahmundry, Andhra Pradesh')}
          target="_blank"
          rel="noopener noreferrer"
        >
          <span class="link-card__icon">
            <Icon name="map" />
          </span>
          <span class="link-card__body">
            <span class="card__title">{t('map.openGoogle')}</span>
            <span class="card__meta">{t('map.googleNote')}</span>
          </span>
          <span class="link-card__go">
            <Icon name="external" size={20} />
            <span class="visually-hidden">{t('links.opensNewTab')}</span>
          </span>
        </a>
        {FLAGS.geolocation ? <GroupOnMap state={group.state} members={group.members} /> : null}
        {/* Placeholder members: only where real groups are off, and not in production (OQ-044). */}
        {SHOW_SAMPLES && group.state === 'off' ? (
          <>
            <section class="section" aria-labelledby="map-members-title">
              <h2 id="map-members-title" class="section__title">
                <Bi k="map.members" />
              </h2>
              <ul class="card-list card-list--flush">
                <li class="card">
                  <p class="card__title">{t('fg.nav.profile')}</p>
                  <p class="card__meta">{t('map.member.off')}</p>
                </li>
                <li class="card">
                  <p class="card__title">[Member 2]</p>
                  <p class="card__meta">{t('map.member.live')}</p>
                </li>
                <li class="card">
                  <p class="card__title">[Member 3]</p>
                  <p class="card__meta">{t('map.member.stale')}</p>
                </li>
              </ul>
            </section>
            <div class="field field--check">
              <input id="map-only-group" type="checkbox" checked disabled />
              <label for="map-only-group">
                <Bi k="map.onlyGroup" />
              </label>
            </div>
          </>
        ) : null}
        {FLAGS.myGroup ? null : (
          <div class="actions">
            <a class="button button--secondary" href={hrefFor('group')}>
              <Bi k="map.manage" />
            </a>
          </div>
        )}
        {/* Every note sits together at the bottom, not between the map and its controls. */}
        <div class="page-foot">
          {LiveMap === null ? null : <p class="note">{t('map.live.area')}</p>}
          <p class="note">{t('map.noHistory')}</p>
          <p class="note">{t('map.attribution')}</p>
        </div>
      </Fold>
      {FLAGS.myGroup && FLAGS.geolocation && LiveMap !== null ? (
        <GroupCard
          state={group.state}
          members={group.members}
          onlyGroup={onlyGroup.value}
          onOnlyGroup={(next) => {
            onlyGroup.value = next;
          }}
        />
      ) : null}
    </>
  );
}
