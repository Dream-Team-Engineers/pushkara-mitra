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
} from '../../shared/data/places';
import { osmPointUrl, osmDirectionsUrl, osmSearchUrl } from '../../shared/data/sourceLinks';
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
import { Icon } from '../../shared/ui/Icon';
import { Fold } from '../../shared/ui/Fold';
import { TopBar } from '../../shared/ui/Layout';
import { Spinner } from '../../shared/ui/Status';
import { theme } from '../../shared/ui/theme';
import type { LiveMapProps } from './LiveMap';
import { flavorFor, MAP_BOUNDS } from './mapStyle';
import { PLACE_ICON } from './placeIcons';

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

type Filter = 'all' | PlaceCategory;
const PAGE = 20;
const CATEGORY_KEY = {
  ghat: 'map.cat.ghat',
  temple: 'map.cat.temple',
  hospital: 'map.cat.hospital',
} as const satisfies Record<PlaceCategory, MessageKey>;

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
  return `${placeName(place)}, ${t(CATEGORY_KEY[place.category])}`;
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

function CategoryChips({
  filter,
  places,
  onChange,
}: {
  readonly filter: Filter;
  readonly places: readonly Place[];
  readonly onChange: (next: Filter) => void;
}) {
  const options: readonly Filter[] = ['all', ...PLACE_CATEGORIES];
  return (
    <div class="place-chips" role="group" aria-label={t('map.places.filter')}>
      {options.map((option) => {
        const count =
          option === 'all'
            ? places.length
            : places.filter((place) => place.category === option).length;
        return (
          <button
            key={option}
            type="button"
            class="place-chip"
            aria-pressed={filter === option}
            onClick={() => {
              onChange(option);
            }}
          >
            {option === 'all' ? null : <Icon name={PLACE_ICON[option]} size={14} />}
            <span>{t(option === 'all' ? 'map.cat.all' : CATEGORY_KEY[option])}</span>
            <span class="place-chip__count">{count}</span>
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
      <ul class="legend legend--places">
        {PLACE_CATEGORIES.map((category) => (
          <li key={category}>
            <span class={`map-pin map-pin--${category} map-pin--legend`} aria-hidden="true">
              <Icon name={PLACE_ICON[category]} size={16} />
            </span>
            {t(CATEGORY_KEY[category])}
          </li>
        ))}
      </ul>
      <p class="note">{t('map.places.unverified')}</p>
      {sorted.length === 0 ? <p class="note">{t('map.places.empty')}</p> : null}
      <ul class="card-list card-list--flush">
        {sorted.slice(0, shown.value).map(({ place, km }) => (
          <li
            key={place.id}
            class={place.id === selectedId ? 'card place-card is-selected' : 'card place-card'}
          >
            <span class={`map-pin map-pin--${place.category} map-pin--legend`} aria-hidden="true">
              <Icon name={PLACE_ICON[place.category]} size={16} />
            </span>
            <div class="place-card__text">
              <p class="card__title">{placeName(place)}</p>
              <p class="card__meta">
                {t(CATEGORY_KEY[place.category])}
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

function LocateControl({ outside }: { readonly outside: boolean }) {
  const state = deviceLocation.value;
  return (
    <section class="locate" aria-label={t('map.locate.start')}>
      <p class="note note--flush" role="status">
        {state.status === 'asking'
          ? t('map.locate.asking')
          : state.status === 'on'
            ? outside
              ? t('map.locate.outside')
              : t('map.locate.on', { m: Math.round(state.position.accuracyM) })
            : state.status === 'off'
              ? t(FAILURE_TEXT[state.reason])
              : null}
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

/** The "my location" button floats on the map (bottom right, above the zoom and scale). */
function LocateFab() {
  const state = deviceLocation.value;
  const on = state.status === 'on' || state.status === 'asking';
  return (
    <button
      type="button"
      class={on ? 'locate-fab is-on' : 'locate-fab'}
      aria-pressed={on}
      onClick={() => {
        if (on) stopDeviceLocation();
        else startDeviceLocation();
      }}
    >
      <Icon name="map" size={20} />
      <span>{on ? t('map.locate.stop') : t('map.locate.start')}</span>
    </button>
  );
}

/**
 * The bottom sheet under the map. Collapsed it shows the selected place (or a one-line summary);
 * opened it holds the legend and the full list. It is a normal button and region, not a drag gesture,
 * so it works with a keyboard and a screen reader.
 */
function MapSheet({
  places,
  selected,
  selectedId,
  from,
  onSelect,
}: {
  readonly places: readonly Place[];
  readonly selected: Place | undefined;
  readonly selectedId: string | null;
  readonly from: { readonly lat: number; readonly lng: number } | null;
  readonly onSelect: (id: string) => void;
}) {
  const open = useSignal(false);
  const km = selected === undefined || from === null ? null : distanceKm(from, selected);
  return (
    <section class={open.value ? 'map-sheet is-open' : 'map-sheet'} aria-labelledby="places-title">
      <button
        type="button"
        class="map-sheet__handle"
        aria-expanded={open.value}
        aria-controls="map-sheet-body"
        onClick={() => {
          open.value = !open.value;
        }}
      >
        <span class="map-sheet__grip" aria-hidden="true" />
        <span id="places-title" class="map-sheet__title">
          {t('map.places.title')}
        </span>
        <span class="place-chip__count">{t('map.places.count', { n: places.length })}</span>
        <Icon name="chevron" size={20} />
      </button>
      {selected === undefined ? null : (
        <div class="map-sheet__selected" role="status">
          <span class={`map-pin map-pin--${selected.category} map-pin--legend`} aria-hidden="true">
            <Icon name={PLACE_ICON[selected.category]} size={18} />
          </span>
          <div class="place-card__text">
            <p class="map-sheet__name">{placeName(selected)}</p>
            <p class="card__meta">
              {t('map.places.selected')} · {t(CATEGORY_KEY[selected.category])}
              {km === null ? '' : ' · ' + t('map.places.away', { km: km.toFixed(1) })}
            </p>
          </div>
        </div>
      )}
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

export default function MapScreen() {
  const chips = useSignal(false);
  const cardClosed = useSignal(false);
  const group = useMapGroup();
  const people = mapPeople(group.members);
  const live = useSignal<ComponentType<LiveMapProps> | null>(null);
  // 'pending' until we know whether the real map can load, so the schematic sample is not flashed first.
  const phase = useSignal<'pending' | 'fallback'>('pending');
  const attempt = useSignal(0);
  const outside = useSignal(false);
  const places = useSignal<readonly Place[]>([]);
  const filter = useSignal<Filter>('all');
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
  const visible =
    filter.value === 'all'
      ? places.value
      : places.value.filter((place) => place.category === filter.value);

  const visibleOnMap = visible.filter(onMap);

  // The design keeps one ghat card over the map: the place asked for, else the main Pushkar Ghat.
  const ghats = places.value.filter((place) => place.category === 'ghat' && onMap(place));
  const mainGhat = ghats.find((place) => place.name.startsWith('Pushkar')) ?? ghats[0];
  const card =
    focused ??
    (mainGhat === undefined || selectedId.value !== null || cardClosed.value
      ? null
      : {
          name: placeName(mainGhat),
          subtitle: mainGhat.area ?? t(CATEGORY_KEY[mainGhat.category]),
          lat: mainGhat.lat,
          lng: mainGhat.lng,
        });

  return (
    <>
      <TopBar title={t('fg.map.title')}>
        <button
          type="button"
          class="fg-icon-button"
          aria-label={t('fg.map.layers')}
          aria-pressed={chips.value}
          onClick={() => {
            chips.value = !chips.value;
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
          <div class="map-stage">
            <LiveMap
              flavor={flavorFor(theme.value)}
              position={position}
              places={visibleOnMap}
              placeLabel={pinLabel}
              selectedId={selectedId.value}
              onSelect={(id) => {
                selectedId.value = id;
              }}
              onOutside={(value) => {
                outside.value = value;
              }}
              people={people}
              focus={focused}
            />
            {chips.value && places.value.length > 0 ? (
              <CategoryChips
                filter={filter.value}
                places={places.value}
                onChange={(next) => {
                  filter.value = next;
                  selectedId.value = null;
                }}
              />
            ) : null}
            {FLAGS.geolocation ? <LocateFab /> : null}
          </div>
          {card === null ? null : (
            <section class="fg-card fg-place" aria-label={card.name}>
              <div class="fg-place__row">
                <img src="/design/map-card.webp" width={92} height={76} alt="" aria-hidden="true" />
                <div class="fg-line-card__text">
                  <h2>{card.name}</h2>
                  <p>{card.subtitle}</p>
                </div>
                <button
                  type="button"
                  class="fg-icon-button"
                  aria-label={t('more.close')}
                  onClick={() => {
                    mapFocus.value = null;
                    cardClosed.value = true;
                  }}
                >
                  <Icon name="close" size={16} />
                </button>
              </div>
              <a
                class="fg-button"
                href={osmDirectionsUrl(card.lat, card.lng)}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t('fg.map.directions')} ↗
                <span class="visually-hidden">{t('links.opensNewTab')}</span>
              </a>
            </section>
          )}
          {places.value.length > 0 ? (
            <MapSheet
              places={visible}
              selected={places.value.find((place) => place.id === selectedId.value)}
              selectedId={selectedId.value}
              from={position !== null && !outside.value ? position : null}
              onSelect={(id) => {
                selectedId.value = id;
              }}
            />
          ) : null}
          {group.state === 'in' ? (
            <p class={sharing.value ? 'state-line is-on' : 'state-line'} role="status">
              <span class="state-line__dot" aria-hidden="true" />
              {t(sharing.value ? 'group.live.sharingOn' : 'map.sharing.off')}
            </p>
          ) : null}
        </>
      )}
      <Fold icon="layers" label={t('fg.fold.map')} open={deviceLocation.value.status !== 'idle'}>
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
        <GroupOnMap state={group.state} members={group.members} />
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
        <div class="actions">
          <a class="button button--secondary" href={hrefFor('group')}>
            <Bi k="map.manage" />
          </a>
        </div>
        {/* Every note sits together at the bottom, not between the map and its controls. */}
        <div class="page-foot">
          {LiveMap === null ? null : <p class="note">{t('map.live.area')}</p>}
          <p class="note">{t('map.noHistory')}</p>
          <p class="note">{t('map.attribution')}</p>
        </div>
      </Fold>
    </>
  );
}
