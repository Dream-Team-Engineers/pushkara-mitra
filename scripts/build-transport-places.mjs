#!/usr/bin/env node
/**
 * Adds railway stations, the airport terminal and the main bus stands to web/public/maps/places.json
 * (category "transport"), read from the map archive that this site already serves
 * (web/public/maps/godavari.pmtiles). That archive is OpenStreetMap data (ODbL) from a Protomaps
 * build, so this needs no network and adds no new data source (OQ-036 covers the attribution).
 * Every place stays unverified, like the rest of places.json; nothing here is official guidance.
 *
 * Usage: node scripts/build-transport-places.mjs [archive] [places.json]
 * Re-run after rebuilding the archive (scripts/build-map-extract.mjs). It replaces only the
 * transport places and keeps every other place exactly as it is.
 * @mapbox/vector-tile and pbf come with maplibre-gl (already a dependency); nothing new is installed.
 */
import { Buffer } from 'node:buffer';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { PMTiles } from 'pmtiles';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const archivePath = resolve(root, process.argv[2] ?? 'web/public/maps/godavari.pmtiles');
const placesPath = resolve(root, process.argv[3] ?? 'web/public/maps/places.json');
// Same box as MAP_BOUNDS in web/src/features/map/mapStyle.ts (west, south, east, north).
const [west, south, east, north] = [81.6, 16.88, 81.95, 17.28];

const bytes = readFileSync(archivePath);
const source = {
  getKey: () => archivePath,
  getBytes: async (offset, length) => ({
    data: bytes.buffer.slice(bytes.byteOffset + offset, bytes.byteOffset + offset + length),
  }),
};
const archive = new PMTiles(source);
const header = await archive.getHeader();
const z = header.maxZoom;
const lon2x = (lon) => Math.floor(((lon + 180) / 360) * 2 ** z);
const lat2y = (lat) => {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
};

/** Protomaps feature ids carry the OpenStreetMap id: type * 2^44 + id (1 node, 2 way, 3 relation). */
function osmId(featureId) {
  const span = 2 ** 44;
  const type = ['', 'node', 'way', 'relation'][Math.floor(featureId / span)];
  return type === undefined || type === '' ? null : `${type}/${featureId % span}`;
}

/** Which travel places to keep, and as what. Small roadside bus stops are left out. */
function modeOf(kind, name) {
  if (kind === 'station' || kind === 'halt') return 'rail';
  if (kind === 'terminal' && /airport/i.test(name)) return 'air';
  if (kind === 'bus_station' && /APSRTC|bus stand/i.test(name) && !/parking/i.test(name)) {
    return 'bus';
  }
  return null;
}

const found = new Map();
for (let x = lon2x(west); x <= lon2x(east); x += 1) {
  for (let y = lat2y(north); y <= lat2y(south); y += 1) {
    const tile = await archive.getZxy(z, x, y);
    if (tile === undefined) continue;
    let data = Buffer.from(tile.data);
    if (data[0] === 0x1f) data = gunzipSync(data);
    const layer = new VectorTile(new PbfReader(data)).layers['pois'];
    if (layer === undefined) continue;
    for (let i = 0; i < layer.length; i += 1) {
      const feature = layer.feature(i);
      const name = String(feature.properties['name'] ?? '')
        .replace(/\s+,\s*/g, ', ')
        .trim();
      const mode = modeOf(feature.properties['kind'], name);
      const id = osmId(Number(feature.id));
      if (mode === null || name === '' || id === null || found.has(id)) continue;
      const geometry = feature.toGeoJSON(x, y, z).geometry;
      if (geometry.type !== 'Point') continue;
      const [lng, lat] = geometry.coordinates;
      if (lng < west || lng > east || lat < south || lat > north) continue;
      const entry = {
        id,
        category: 'transport',
        mode,
        name,
        lat: Math.round(lat * 1e5) / 1e5,
        lng: Math.round(lng * 1e5) / 1e5,
      };
      const te = String(feature.properties['name:te'] ?? '').trim();
      if (te !== '') entry.nameTe = te;
      const hi = String(feature.properties['name:hi'] ?? '').trim();
      if (hi !== '') entry.nameHi = hi;
      found.set(id, entry);
    }
  }
}

// One pin per name (OpenStreetMap sometimes maps a stand twice, a few metres apart).
const byName = new Map();
for (const place of [...found.values()].sort((a, b) => a.id.localeCompare(b.id))) {
  if (!byName.has(place.name)) byName.set(place.name, place);
}
const transport = [...byName.values()];

const file = JSON.parse(readFileSync(placesPath, 'utf8'));
const places = [...file.places.filter((place) => place.category !== 'transport'), ...transport];
places.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
writeFileSync(placesPath, `${JSON.stringify({ ...file, places })}\n`, 'utf8');
const count = (mode) => transport.filter((place) => place.mode === mode).length;
console.log(
  `transport: ${count('rail')} railway stations, ${count('air')} airport, ${count('bus')} bus stands`,
);
