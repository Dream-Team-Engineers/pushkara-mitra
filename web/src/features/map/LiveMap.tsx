import {
  addProtocol,
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  ScaleControl,
  setWorkerUrl,
  type GeoJSONSource,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { Protocol } from 'pmtiles';
import { render } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import type { Place } from '../../shared/data/places';
import type { MapFocus } from '../../shared/map/focusTarget';
import { Icon } from '../../shared/ui/Icon';
import { PLACE_ICON } from './placeIcons';
import type { DevicePosition } from '../../shared/location/deviceLocation';
import { t } from '../../shared/i18n/i18n';
import {
  buildStyle,
  MAP_BOUNDS,
  MAP_CENTER,
  MAP_MAX_ZOOM,
  MAP_START_ZOOM,
  type MapFlavor,
} from './mapStyle';

/**
 * The real map (ADR 0016). Loaded on demand from the Map screen, only when the regional archive is
 * present, so the rest of the app does not pay for MapLibre. The worker is a file on this origin
 * (the page policy allows `worker-src 'self'` only). The device position, when given, is drawn as a
 * dot and never leaves this component: no storage, no logging, no network.
 *
 * Places are clustered by the map itself (numbered bubbles that split as you zoom in); single
 * places are drawn as pin buttons so keyboard and screen-reader users can reach them.
 */
let ready = false;
function prepare(): void {
  if (ready) return;
  ready = true;
  setWorkerUrl(workerUrl);
  addProtocol('pmtiles', new Protocol().tile);
}

export function isInsideMapArea(position: DevicePosition): boolean {
  const [west, south, east, north] = MAP_BOUNDS;
  return (
    position.lng >= west && position.lng <= east && position.lat >= south && position.lat <= north
  );
}

const SOURCE = 'places';
/** Clusters break apart at this zoom, so a single place is always reachable by zooming in. */
const CLUSTER_MAX_ZOOM = 15;
const SINGLE_ZOOM = CLUSTER_MAX_ZOOM + 1;

function toGeoJson(places: readonly Place[]) {
  return {
    type: 'FeatureCollection' as const,
    features: places.map((place) => ({
      type: 'Feature' as const,
      properties: { id: place.id },
      geometry: { type: 'Point' as const, coordinates: [place.lng, place.lat] },
    })),
  };
}

/** Everything a pin's name must not be written over. */
const KEEP_CLEAR =
  '.map-pin-holder, .map-group, .map-fab, .maplibregl-ctrl, .fg-sos-fab, .map-stage.is-full ~ .fg-place';

/**
 * Writes each pin's name on whichever side is clear, and leaves it out when neither is, so that
 * names are never cut off at the edge or written over each other. The selected pin goes first.
 */
function arrangeNames(box: HTMLElement): void {
  const frame = box.getBoundingClientRect();
  if (frame.width === 0) return;
  const taken = [...document.querySelectorAll(KEEP_CLEAR)].map((el) => el.getBoundingClientRect());
  const labels = [...box.querySelectorAll<HTMLElement>('.map-pin__label')].sort(
    (a, b) =>
      Number(b.previousElementSibling?.classList.contains('is-selected')) -
      Number(a.previousElementSibling?.classList.contains('is-selected')),
  );
  const clear = (rect: DOMRect): boolean =>
    rect.left >= frame.left &&
    rect.right <= frame.right &&
    taken.every(
      (other) =>
        other.width === 0 ||
        rect.right <= other.left ||
        rect.left >= other.right ||
        rect.bottom <= other.top ||
        rect.top >= other.bottom,
    );
  for (const label of labels) {
    label.classList.remove('is-left', 'is-crowded');
    let rect = label.getBoundingClientRect();
    if (rect.width === 0) continue;
    if (!clear(rect)) {
      label.classList.add('is-left');
      rect = label.getBoundingClientRect();
    }
    if (clear(rect)) taken.push(rect);
    else label.classList.add('is-crowded');
  }
}

/** A group member who is sharing, drawn as a labelled dot (ADR 0017). Memory only. */
export interface MapPerson {
  readonly id: string;
  readonly label: string;
  readonly lat: number;
  readonly lng: number;
  readonly you: boolean;
  /** The member's colour (0 to 5), matching their avatar in the member list. */
  readonly tone?: number;
}

export interface LiveMapProps {
  readonly flavor: MapFlavor;
  readonly position: DevicePosition | null;
  readonly onOutside: (outside: boolean) => void;
  /** Places to draw (already filtered by category) and the label for each pin. */
  readonly places?: readonly Place[];
  readonly placeLabel?: (place: Place) => string;
  readonly selectedId?: string | null;
  readonly onSelect?: (id: string) => void;
  /** Group members who are sharing. The map fits them into view the first time they appear. */
  readonly people?: readonly MapPerson[];
  /** Optional focused stay/station/hub chosen from another screen. */
  readonly focus?: MapFocus | null;
  /** Short name written beside a pin; `key` places show it always, others only when selected. */
  readonly pinText?: (place: Place) => { readonly text: string; readonly key: boolean };
  /** Drawn as selected without moving the map (the place the card shows). */
  readonly highlightId?: string | null;
  /** Accessible name of the north button; no button when not given. */
  readonly northLabel?: string;
  /** Filling the screen: one finger moves the map, as there is no page to scroll behind it. */
  readonly full?: boolean;
  /** Where the map opens; the whole-region view when not given. */
  readonly start?: { readonly lat: number; readonly lng: number; readonly zoom: number };
  /** A new object each time the "centre" button is pressed. */
  readonly centreOn?: { readonly lat: number; readonly lng: number } | null;
}

export function LiveMap({
  flavor,
  position,
  onOutside,
  places = [],
  placeLabel = (place) => place.name,
  selectedId = null,
  onSelect,
  people = [],
  focus = null,
  start,
  centreOn = null,
  pinText,
  highlightId = null,
  northLabel,
  full = false,
}: LiveMapProps) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const dot = useRef<Marker | null>(null);
  const focusPin = useRef<Marker | null>(null);
  const pins = useRef<Map<string, { marker: Marker; element: HTMLButtonElement }>>(new Map());
  const centred = useRef(false);
  const personMarkers = useRef<Map<string, { marker: Marker; element: HTMLDivElement }>>(new Map());
  const fitted = useRef(false);
  const styledWith = useRef(flavor);
  // The latest props, read by map event handlers that are registered once.
  const latest = useRef({ places, placeLabel, selectedId, onSelect, pinText, highlightId });
  latest.current = { places, placeLabel, selectedId, onSelect, pinText, highlightId };

  useEffect(() => {
    if (container.current === null) return undefined;
    prepare();
    const instance = new MapLibreMap({
      container: container.current,
      style: buildStyle(window.location.origin, flavor),
      center: start === undefined ? [...MAP_CENTER] : [start.lng, start.lat],
      zoom: start?.zoom ?? MAP_START_ZOOM,
      minZoom: 9,
      maxZoom: MAP_MAX_ZOOM,
      maxBounds: [
        [MAP_BOUNDS[0] - 0.05, MAP_BOUNDS[1] - 0.05],
        [MAP_BOUNDS[2] + 0.05, MAP_BOUNDS[3] + 0.05],
      ],
      attributionControl: { compact: true },
      cooperativeGestures: true,
    });
    // Top left: the Map screen's group pill sits top right and its place card at the bottom.
    if (northLabel !== undefined) {
      const north = document.createElement('button');
      north.type = 'button';
      north.className = 'maplibregl-ctrl map-north';
      north.setAttribute('aria-label', northLabel);
      north.textContent = 'N';
      north.addEventListener('click', () => {
        instance.easeTo({ bearing: 0, pitch: 0 });
      });
      instance.addControl(
        {
          onAdd: () => north,
          onRemove: () => {
            north.remove();
          },
        },
        'top-left',
      );
    }
    instance.addControl(new NavigationControl({ showCompass: false }), 'top-left');
    instance.addControl(new ScaleControl({ unit: 'metric' }), 'bottom-left');

    const applySelection = (): void => {
      for (const [id, pin] of pins.current) {
        const selected = id === (latest.current.selectedId ?? latest.current.highlightId);
        pin.element.classList.toggle('is-selected', selected);
        if (selected) pin.element.setAttribute('aria-current', 'true');
        else pin.element.removeAttribute('aria-current');
      }
    };

    /** Adds the place source and layers. Runs for every style load, so a theme change keeps the pins. */
    const addPlaceLayers = (): void => {
      if (instance.getSource(SOURCE) === undefined) {
        instance.addSource(SOURCE, {
          type: 'geojson',
          data: toGeoJson(latest.current.places),
          cluster: true,
          clusterRadius: 34,
          clusterMaxZoom: CLUSTER_MAX_ZOOM,
        });
      }
      if (instance.getLayer('place-clusters') !== undefined) return;
      instance.addLayer({
        id: 'place-clusters',
        type: 'circle',
        source: SOURCE,
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': '#e0861a',
          'circle-radius': ['step', ['get', 'point_count'], 19, 10, 23, 50, 29],
          'circle-stroke-width': 3,
          'circle-stroke-color': '#ffffff',
        },
      });
      instance.addLayer({
        id: 'place-cluster-count',
        type: 'symbol',
        source: SOURCE,
        filter: ['has', 'point_count'],
        layout: {
          'text-field': ['get', 'point_count_abbreviated'],
          'text-font': ['Noto Sans Medium'],
          'text-size': 15,
          'text-allow-overlap': true,
        },
        paint: { 'text-color': '#ffffff' },
      });
      // Invisible: only used to find the single places in view, which are then drawn as pin buttons.
      instance.addLayer({
        id: 'place-points',
        type: 'circle',
        source: SOURCE,
        filter: ['!', ['has', 'point_count']],
        paint: { 'circle-radius': 16, 'circle-opacity': 0 },
      });
    };

    const syncPins = (): void => {
      if (instance.getLayer('place-points') === undefined) return;
      const inView = new Set<string>();
      for (const feature of instance.queryRenderedFeatures({ layers: ['place-points'] })) {
        const id: unknown = feature.properties['id'];
        if (typeof id !== 'string') continue;
        inView.add(id);
        if (pins.current.has(id)) continue;
        const place = latest.current.places.find((candidate) => candidate.id === id);
        if (place === undefined) continue;
        const element = document.createElement('button');
        element.type = 'button';
        element.className = `map-pin map-pin--${place.category}`;
        element.setAttribute('aria-label', latest.current.placeLabel(place));
        render(<Icon name={PLACE_ICON[place.category]} size={18} />, element);
        element.addEventListener('click', () => {
          latest.current.onSelect?.(place.id);
        });
        // MapLibre moves the marker's own element with a transform, so the pin shape sits inside a holder.
        const holder = document.createElement('div');
        holder.className = 'map-pin-holder';
        holder.append(element);
        const written = latest.current.pinText?.(place);
        if (written !== undefined) {
          const label = document.createElement('span');
          label.className = written.key ? 'map-pin__label is-key' : 'map-pin__label';
          label.setAttribute('aria-hidden', 'true');
          label.textContent = written.text;
          holder.append(label);
        }
        const marker = new Marker({ element: holder, anchor: 'bottom' })
          .setLngLat([place.lng, place.lat])
          .addTo(instance);
        pins.current.set(id, { marker, element });
      }
      for (const [id, pin] of pins.current) {
        if (inView.has(id)) continue;
        pin.marker.remove();
        pins.current.delete(id);
      }
      applySelection();
      arrangeNames(instance.getContainer());
    };

    instance.on('style.load', addPlaceLayers);
    instance.on('moveend', syncPins);
    instance.on('idle', syncPins);
    instance.on('click', 'place-clusters', (event) => {
      const feature = instance.queryRenderedFeatures(event.point, {
        layers: ['place-clusters'],
      })[0];
      const clusterId: unknown = feature?.properties['cluster_id'];
      const source = instance.getSource<GeoJSONSource>(SOURCE);
      if (feature === undefined || typeof clusterId !== 'number' || source === undefined) return;
      const center = (feature.geometry as { coordinates: [number, number] }).coordinates;
      void source.getClusterExpansionZoom(clusterId).then((zoom) => {
        instance.easeTo({ center, zoom });
      });
    });
    map.current = instance;
    return () => {
      dot.current?.remove();
      dot.current = null;
      focusPin.current?.remove();
      focusPin.current = null;
      for (const pin of pins.current.values()) pin.marker.remove();
      pins.current.clear();
      for (const person of personMarkers.current.values()) person.marker.remove();
      personMarkers.current.clear();
      fitted.current = false;
      instance.remove();
      map.current = null;
      centred.current = false;
    };
    // The map is created once; theme changes restyle it below.
  }, []);

  useEffect(() => {
    // The map starts with this flavour; only a later theme change restyles it.
    if (styledWith.current === flavor) return;
    styledWith.current = flavor;
    map.current?.setStyle(buildStyle(window.location.origin, flavor));
  }, [flavor]);

  useEffect(() => {
    const instance = map.current;
    if (instance === null) return;
    if (position === null) {
      dot.current?.remove();
      dot.current = null;
      centred.current = false;
      onOutside(false);
      return;
    }
    const outside = !isInsideMapArea(position);
    onOutside(outside);
    if (outside) {
      dot.current?.remove();
      dot.current = null;
      return;
    }
    if (dot.current === null) {
      const element = document.createElement('div');
      element.className = 'you-dot';
      element.setAttribute('role', 'img');
      element.setAttribute('aria-label', t('map.locate.here'));
      dot.current = new Marker({ element }).setLngLat([position.lng, position.lat]).addTo(instance);
    } else {
      dot.current.setLngLat([position.lng, position.lat]);
    }
    if (!centred.current) {
      centred.current = true;
      instance.flyTo({
        center: [position.lng, position.lat],
        zoom: Math.max(instance.getZoom(), 15),
      });
    }
  }, [position, onOutside]);

  // Group members: one marker each, moved in place, removed when they stop sharing.
  useEffect(() => {
    const instance = map.current;
    if (instance === null) return;
    const shown = people.filter((person) => isInsideMapArea({ ...person, accuracyM: 0 }));
    const ids = new Set(shown.map((person) => person.id));
    for (const [id, entry] of personMarkers.current) {
      if (ids.has(id)) continue;
      entry.marker.remove();
      personMarkers.current.delete(id);
    }
    for (const person of shown) {
      let entry = personMarkers.current.get(person.id);
      if (entry === undefined) {
        // A pin: a round badge with the initial, and the first name underneath.
        const element = document.createElement('div');
        const tone = person.tone === undefined ? '' : ` tone-${String(person.tone)}`;
        element.className = (person.you ? 'person-pin person-pin--you' : 'person-pin') + tone;
        element.setAttribute('role', 'img');
        const badge = document.createElement('span');
        badge.className = 'person-pin__dot';
        badge.setAttribute('aria-hidden', 'true');
        const name = document.createElement('span');
        name.className = 'person-pin__name';
        name.setAttribute('aria-hidden', 'true');
        element.append(badge, name);
        const marker = new Marker({ element, anchor: 'top' })
          .setLngLat([person.lng, person.lat])
          .addTo(instance);
        entry = { marker, element };
        personMarkers.current.set(person.id, entry);
      } else {
        entry.marker.setLngLat([person.lng, person.lat]);
      }
      const [badge, name] = entry.element.children;
      if (badge !== undefined) badge.textContent = person.label.slice(0, 1).toUpperCase();
      if (name !== undefined) name.textContent = person.label;
      entry.element.setAttribute('aria-label', person.label);
      entry.element.title = person.label;
    }
    if (!fitted.current && shown.length > 0) {
      fitted.current = true;
      const bounds = new LngLatBounds();
      for (const person of shown) bounds.extend([person.lng, person.lat]);
      instance.fitBounds(bounds, { padding: 60, maxZoom: 17, duration: 0 });
    }
  }, [people]);

  // A different set of places (a category chip): replace the data and let the map redraw the pins.
  useEffect(() => {
    const instance = map.current;
    if (instance === null) return;
    for (const pin of pins.current.values()) pin.marker.remove();
    pins.current.clear();
    const source = instance.getSource<GeoJSONSource>(SOURCE);
    void source?.setData(toGeoJson(places));
  }, [places]);

  // A selection: highlight its pin and bring it into view, zoomed in far enough to be a single pin.
  useEffect(() => {
    const instance = map.current;
    for (const [id, pin] of pins.current) {
      const selected = id === (selectedId ?? highlightId);
      pin.element.classList.toggle('is-selected', selected);
      if (selected) pin.element.setAttribute('aria-current', 'true');
      else pin.element.removeAttribute('aria-current');
    }
    const place = places.find((candidate) => candidate.id === selectedId);
    if (instance !== null && place !== undefined) {
      instance.flyTo({
        center: [place.lng, place.lat],
        zoom: Math.max(instance.getZoom(), SINGLE_ZOOM),
      });
    }
  }, [selectedId, places]);

  // Focused Stay or Transit Hub from another screen: drop a highlighted pin and fly to it.
  useEffect(() => {
    const instance = map.current;
    if (instance === null) return;
    focusPin.current?.remove();
    focusPin.current = null;
    if (focus === null) return;
    const element = document.createElement('div');
    element.className = 'map-pin map-pin--ghat is-selected';
    element.setAttribute('role', 'img');
    element.setAttribute('aria-label', focus.name);
    render(<Icon name="map" size={18} />, element);
    const holder = document.createElement('div');
    holder.className = 'map-pin-holder';
    holder.append(element);
    focusPin.current = new Marker({ element: holder, anchor: 'bottom' })
      .setLngLat([focus.lng, focus.lat])
      .addTo(instance);
    instance.flyTo({
      center: [focus.lng, focus.lat],
      zoom: Math.max(instance.getZoom(), SINGLE_ZOOM),
    });
  }, [focus]);

  useEffect(() => {
    const instance = map.current;
    if (instance === null || centreOn === null) return;
    instance.flyTo({
      center: [centreOn.lng, centreOn.lat],
      zoom: Math.max(instance.getZoom(), SINGLE_ZOOM),
    });
  }, [centreOn]);

  useEffect(() => {
    const gestures = map.current?.cooperativeGestures;
    if (full) gestures?.disable();
    else gestures?.enable();
  }, [full]);

  return (
    <div
      class="live-map"
      ref={container}
      role="region"
      aria-label={t('map.live.alt')}
      tabIndex={-1}
    />
  );
}
