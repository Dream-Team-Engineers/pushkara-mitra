// Pushkara Mitra service worker (generated at build time; placeholders are replaced by web/build/sw.ts).
// Only exact, own, static GET resources are cached, plus a last good copy of three public lists (DATA
// below). No query strings, no Authorization requests, no other /api path, nothing under /auth or
// /admin. Nothing user-specific, and never a location, is ever cached.
const CACHE_PREFIX = 'pushkara-app-';
// Caches written by the earlier public prototype worker; removed once this worker takes over.
const LEGACY_PREFIX = 'pushkara-static-prototype-';
const CACHE_NAME = CACHE_PREFIX + '__VERSION__';
const PRECACHE = __PRECACHE__;
const OPTIONAL = __OPTIONAL__;
const ALLOWED = new Set(PRECACHE.concat(OPTIONAL));
// Offline map: saved only after the person taps "Save map" (never at install). It has its own
// cache, named after the map files, so an app update that leaves the map alone keeps it.
const MAP_PREFIX = 'pushkara-map-';
const MAP_CACHE = MAP_PREFIX + '__MAP_VERSION__';
const MAP = __MAP__;
const MAP_SET = new Set(MAP);
const MAP_DONE = '/__map-saved__';
// The code that draws the map is stored too, so the map screen opens with no signal.
const MAP_CODE = OPTIONAL.filter((path) => /^\/assets\/(?:LiveMap|maplibre-gl-worker)-/.test(path));

// Emergency numbers, ghats and help points: public, the same for everyone, needed with no signal
// (ADR 0003). The network is always asked first; the saved copy answers only when it cannot. The
// cache is not named after the build, so an app update keeps it.
const DATA_CACHE = 'pushkara-data-v1';
const DATA = [
  '/api/public/content/helplines',
  '/api/public/content/ghats',
  '/api/public/content/help-points',
];
const DATA_SET = new Set(DATA);
const CMS_DATA_SET = new Set([
  '/api/public/cms/notices',
  '/api/public/cms/timetables',
  '/api/public/cms/darshan',
  '/api/public/cms/translations',
]);
// Set on the stored copy, so the page can say it is showing saved information.
const SAVED_HEADER = 'X-Saved-Copy';
// On a weak signal, answer from the saved copy before the page gives up (it waits 8 seconds).
const DATA_WAIT_MS = 4000;

const usable = (response) => response !== undefined && response.ok && response.type !== 'opaque';

self.addEventListener('install', (event) => {
  // No skipWaiting here: the page asks the person before an update takes over (SKIP_WAITING below).
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(
        PRECACHE.map(
          (path) => new Request(new URL(path, self.location.origin).href, { cache: 'reload' }),
        ),
      );
      for (const path of PRECACHE) {
        if (!usable(await cache.match(path))) throw new Error('Precache verification failed');
      }
      // Best effort, so the numbers are there even if the screen was never opened. Never fails install.
      await Promise.all(
        DATA.map((path) => {
          const url = new URL(path, self.location.origin).href;
          return fetchData(path, new Request(url, { credentials: 'omit' })).catch(() => undefined);
        }),
      );
    }),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                key.startsWith(LEGACY_PREFIX) ||
                (key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME) ||
                (key.startsWith(MAP_PREFIX) && key !== MAP_CACHE),
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data) return;
  if (data.type === 'SKIP_WAITING') {
    void self.skipWaiting();
    return;
  }
  // Only these two fixed commands exist; they never take a path or a cache name from the page.
  const port = event.ports && event.ports[0];
  if (!port) return;
  if (data.type === 'MAP_STATUS') {
    event.waitUntil(mapSaved().then((ready) => port.postMessage({ ready })));
  } else if (data.type === 'MAP_DOWNLOAD') {
    event.waitUntil(saveMap().then((ready) => port.postMessage({ ready })));
  }
});

async function mapSaved() {
  try {
    return usable(await (await caches.open(MAP_CACHE)).match(MAP_DONE));
  } catch {
    return false;
  }
}

// Fetches every map file whole (a 200 answer, not a range) and stores it. The marker is written
// last, so a download cut short never reports "saved".
async function saveMap() {
  try {
    const maps = await caches.open(MAP_CACHE);
    const app = await caches.open(CACHE_NAME);
    const jobs = MAP.map((path) => [maps, path]).concat(MAP_CODE.map((path) => [app, path]));
    for (const [cache, path] of jobs) {
      if (usable(await cache.match(path))) continue;
      const response = await fetch(
        new Request(new URL(path, self.location.origin).href, {
          cache: 'reload',
          credentials: 'omit',
        }),
      );
      if (!usable(response) || response.status !== 200) throw new Error('Map download failed');
      await cache.put(path, response);
    }
    await maps.put(MAP_DONE, new Response('saved'));
    return true;
  } catch {
    return false;
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('Authorization')) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.search !== '') return;
  if (DATA_SET.has(url.pathname) || CMS_DATA_SET.has(url.pathname)) {
    event.respondWith(respondData(url.pathname, request, event));
    return;
  }
  if (MAP_SET.has(url.pathname)) {
    event.respondWith(respondMap(url.pathname, request));
    return;
  }
  if (!ALLOWED.has(url.pathname)) return;
  event.respondWith(respond(url.pathname, request));
});

// Asks the network and keeps what it says: a good list is saved, a withdrawn one (404) is removed.
async function fetchData(path, request) {
  const fresh = await fetch(request);
  try {
    const cache = await caches.open(DATA_CACHE);
    if (fresh.status === 200) {
      const headers = new Headers(fresh.headers);
      headers.set(SAVED_HEADER, new Date().toISOString());
      await cache.put(path, new Response(await fresh.clone().text(), { status: 200, headers }));
    } else if (fresh.status === 404) {
      await cache.delete(path);
    }
  } catch {
    // Storage refused (full or private mode): the answer still goes to the page.
  }
  return fresh;
}

async function savedData(path) {
  try {
    const saved = await (await caches.open(DATA_CACHE)).match(path);
    return usable(saved) ? saved : undefined;
  } catch {
    return undefined;
  }
}

async function respondData(path, request, event) {
  // Both start at once, so the network request is not delayed by reading the cache.
  const network = fetchData(path, request);
  // A slow answer still updates the saved copy after the page has been served.
  event.waitUntil(network.catch(() => undefined));
  const saved = await savedData(path);
  if (saved === undefined) return network;
  let timer;
  const slow = new Promise((resolve) => {
    timer = setTimeout(() => resolve(saved), DATA_WAIT_MS);
  });
  // A server that is failing or over its limit (429, 5xx) must not hide the numbers.
  const answer = network.then(
    (fresh) => (fresh.status === 429 || fresh.status >= 500 ? saved : fresh),
    () => saved,
  );
  try {
    return await Promise.race([answer, slow]);
  } finally {
    clearTimeout(timer);
  }
}

// Partner phone notifications (ADR 0020) and Pilgrim Alert Web Push (RFC 8291).
// Empty pushes always show the fixed partner nudge; alert payloads validate same-origin routes.
// These handlers make no network request and cache nothing.
self.addEventListener('push', (event) => {
  let payload = null;
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = null;
    }
  }
  if (payload && typeof payload.title === 'string' && typeof payload.body === 'string') {
    const targetUrl =
      typeof payload.url === 'string' && payload.url.startsWith('/') ? payload.url : '/#/alerts';
    event.waitUntil(
      self.registration.showNotification(payload.title, {
        body: payload.body,
        icon: '/icon-192.png',
        tag: 'pushkara-alert',
        renotify: true,
        data: { url: targetUrl },
      }),
    );
    return;
  }
  event.waitUntil(
    self.registration.showNotification('Pushkara Mitra', {
      body: 'A new request is waiting.',
      icon: '/icon-192.png',
      tag: 'partner-nudge',
      renotify: true,
    }),
  );
});

// Opens the alert target (for alerts) or the Partners screen (for partner nudges).
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl =
    event.notification && event.notification.data && typeof event.notification.data.url === 'string'
      ? event.notification.data.url
      : null;
  const target =
    rawUrl !== null && rawUrl.startsWith('/')
      ? rawUrl
      : event.notification && event.notification.tag === 'pushkara-alert'
        ? '/#/alerts'
        : '/#/partners';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      for (const client of windows) {
        if ('focus' in client && 'navigate' in client) {
          return client.focus().then(() => client.navigate(target));
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});

const rangeBlobs = new Map();

// Saved map files are used first (online or not). The tile archive is read in slices, and the
// Cache API cannot store a partial answer, so a slice is cut from the whole saved file here.
async function respondMap(path, request) {
  const cache = await caches.open(MAP_CACHE);
  const cached = await cache.match(path);
  if (!usable(cached)) return fetch(request);
  const range = request.headers.get('Range');
  const parsed = range === null ? null : /^bytes=(\d+)-(\d*)$/.exec(range);
  if (parsed === null) return cached;
  if (!rangeBlobs.has(path)) rangeBlobs.set(path, cached.clone().blob());
  const blob = await rangeBlobs.get(path);
  const start = Number(parsed[1]);
  if (start >= blob.size) {
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': 'bytes */' + blob.size },
    });
  }
  const end = Math.min(parsed[2] === '' ? blob.size - 1 : Number(parsed[2]), blob.size - 1);
  return new Response(blob.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': cached.headers.get('Content-Type') || 'application/octet-stream',
      'Content-Range': 'bytes ' + start + '-' + end + '/' + blob.size,
      'Content-Length': String(end - start + 1),
    },
  });
}

async function respond(path, request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(path);
  if (usable(cached)) return cached;
  // Missing or corrupt entry: drop it and fetch a fresh copy, keeping it for next time.
  if (cached !== undefined) await cache.delete(path);
  const fresh = await fetch(request);
  if (usable(fresh)) await cache.put(path, fresh.clone());
  return fresh;
}
