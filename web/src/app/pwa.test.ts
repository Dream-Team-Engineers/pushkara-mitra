import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { planPrecache, renderServiceWorker } from '../../build/sw';

const TEMPLATE = readFileSync('web/build/sw.template.js', 'utf8');

describe('planPrecache and the map files', () => {
  it('caches the map screen code on first use instead of at install', () => {
    const plan = planPrecache([
      'index.html',
      'assets/LiveMap-abc.js',
      'assets/LiveMap-abc.css',
      'assets/maplibre-gl-worker-def.mjs',
    ]);
    expect(plan.precache.some((path) => /LiveMap|maplibre/.test(path))).toBe(false);
    expect(plan.optional).toEqual([
      '/assets/LiveMap-abc.css',
      '/assets/LiveMap-abc.js',
      '/assets/maplibre-gl-worker-def.mjs',
    ]);
  });

  it('never precaches the map archive, glyphs or sprites', () => {
    const plan = planPrecache([
      'index.html',
      'maps/godavari.pmtiles',
      'maps/fonts/Noto Sans Regular/0-255.pbf',
      'maps/sprites/v4/light.png',
    ]);
    expect([...plan.precache, ...plan.optional].some((path) => path.startsWith('/maps/'))).toBe(
      false,
    );
  });
});

describe('planPrecache', () => {
  const plan = planPrecache([
    'index.html',
    'assets/index-abc.js',
    'assets/home-def.css',
    'fonts/Roboto-400-latin.woff',
    'fonts/Roboto-OFL.txt',
    'fonts/NotoSansDevanagari-400.woff',
    'manifest.webmanifest',
    'sw.js',
    'assets/index-abc.js.map',
  ]);

  it('maps index.html to the root path', () => {
    expect(plan.precache).toContain('/');
    expect(plan.precache).not.toContain('/index.html');
  });

  it('precaches the default-language assets only', () => {
    expect(plan.precache).toEqual([
      '/',
      '/assets/home-def.css',
      '/assets/index-abc.js',
      '/fonts/Roboto-400-latin.woff',
      '/manifest.webmanifest',
    ]);
  });

  it('keeps other-language fonts optional, never the worker, source maps or licence text', () => {
    expect(plan.optional).toEqual(['/fonts/NotoSansDevanagari-400.woff']);
    const all = [...plan.precache, ...plan.optional].join(' ');
    expect(all).not.toMatch(/sw\.js|\.map|\.txt/);
  });
});

interface Harness {
  readonly listeners: Map<string, (event: unknown) => void>;
  readonly stores: Map<string, Map<string, Response>>;
  readonly fetched: string[];
  readonly skipped: boolean[];
}

function load(
  precache: string[],
  version = 'v1',
  fetcher: (url: string) => Response = () => new Response('net', { status: 200 }),
  stores: Map<string, Map<string, Response>> = new Map(),
  map: string[] = [],
  optional: string[] = ['/fonts/opt.woff'],
): Harness {
  const listeners = new Map<string, (event: unknown) => void>();
  const fetched: string[] = [];
  const skipped: boolean[] = [];
  const open = (name: string) => {
    const store = stores.get(name) ?? new Map<string, Response>();
    stores.set(name, store);
    const key = (input: string | Request) =>
      new URL(typeof input === 'string' ? input : input.url, 'https://app.test').pathname;
    return Promise.resolve({
      addAll: (requests: Request[]) => {
        for (const request of requests) {
          fetched.push(request.url);
          store.set(key(request), fetcher(request.url));
        }
        return Promise.resolve();
      },
      match: (input: string | Request) => Promise.resolve(store.get(key(input))),
      put: (input: string | Request, response: Response) => {
        store.set(key(input), response);
        return Promise.resolve();
      },
      delete: (input: string | Request) => Promise.resolve(store.delete(key(input))),
    });
  };
  const sandbox = {
    self: {
      location: { origin: 'https://app.test' },
      addEventListener: (type: string, fn: (event: unknown) => void) => listeners.set(type, fn),
      skipWaiting: () => {
        skipped.push(true);
        return Promise.resolve();
      },
      clients: { claim: () => Promise.resolve() },
    },
    caches: {
      open,
      keys: () => Promise.resolve([...stores.keys()]),
      delete: (name: string) => Promise.resolve(stores.delete(name)),
    },
    fetch: (request: Request) => {
      fetched.push(request.url);
      return Promise.resolve(fetcher(request.url));
    },
    Request,
    Response,
    Headers,
    Date,
    setTimeout,
    clearTimeout,
    URL,
    Set,
    Promise,
    Error,
  };
  const source = renderServiceWorker(TEMPLATE, { precache, optional, map }, version, 'm1');
  runInContext(source, createContext(sandbox));
  return { listeners, stores, fetched, skipped };
}

function fetchEvent(url: string, init: { method?: string; headers?: Record<string, string> } = {}) {
  let handled: Promise<Response> | null = null;
  const request = new Request(url, { method: init.method ?? 'GET', headers: init.headers ?? {} });
  return {
    event: {
      request,
      respondWith: (p: Promise<Response>) => (handled = p),
      waitUntil: () => undefined,
    },
    result: () => handled,
  };
}

async function installed(h: Harness): Promise<void> {
  let wait: Promise<unknown> = Promise.resolve();
  h.listeners.get('install')?.({ waitUntil: (p: Promise<unknown>) => (wait = p) });
  await wait;
}

describe('generated service worker', () => {
  const PRECACHE = ['/', '/assets/app-1.js'];

  it('precaches exactly the planned paths and does not skip waiting by itself', async () => {
    const h = load(PRECACHE);
    await installed(h);
    expect([...(h.stores.get('pushkara-app-v1')?.keys() ?? [])].sort()).toEqual(PRECACHE);
    expect(h.skipped).toEqual([]);
  });

  it('fails the install when a precached response is not usable', async () => {
    const h = load(PRECACHE, 'v1', () => new Response('nope', { status: 500 }));
    await expect(installed(h)).rejects.toThrow('Precache verification failed');
  });

  it('serves cached allow-listed paths and ignores everything else', async () => {
    const h = load(PRECACHE);
    await installed(h);
    const hit = fetchEvent('https://app.test/assets/app-1.js');
    h.listeners.get('fetch')?.(hit.event);
    expect(await (await hit.result())?.text()).toBe('net');

    const ignored = [
      fetchEvent('https://app.test/api/groups'),
      fetchEvent('https://app.test/auth/login'),
      fetchEvent('https://app.test/admin'),
      fetchEvent('https://app.test/assets/app-1.js?x=1'),
      fetchEvent('https://other.test/assets/app-1.js'),
      fetchEvent('https://app.test/assets/app-1.js', { method: 'POST' }),
      fetchEvent('https://app.test/assets/app-1.js', { headers: { Authorization: 'Bearer t' } }),
    ];
    for (const item of ignored) {
      h.listeners.get('fetch')?.(item.event);
      expect(item.result()).toBeNull();
    }
  });

  it('replaces a corrupt cache entry with a fresh copy', async () => {
    const h = load(PRECACHE, 'v1', () => new Response('fresh', { status: 200 }));
    await installed(h);
    h.stores.get('pushkara-app-v1')?.set('/assets/app-1.js', new Response('bad', { status: 500 }));
    const hit = fetchEvent('https://app.test/assets/app-1.js');
    h.listeners.get('fetch')?.(hit.event);
    expect(await (await hit.result())?.text()).toBe('fresh');
    expect(h.stores.get('pushkara-app-v1')?.get('/assets/app-1.js')?.status).toBe(200);
  });

  it('caches an optional font on first use', async () => {
    const h = load(PRECACHE);
    await installed(h);
    const hit = fetchEvent('https://app.test/fonts/opt.woff');
    h.listeners.get('fetch')?.(hit.event);
    await hit.result();
    expect(h.stores.get('pushkara-app-v1')?.has('/fonts/opt.woff')).toBe(true);
  });

  it('deletes only older app caches on activate', async () => {
    const stores = new Map<string, Map<string, Response>>([
      ['pushkara-app-v0', new Map()],
      ['pushkara-static-prototype-v23', new Map()],
      ['unrelated-cache', new Map()],
    ]);
    const h = load(PRECACHE, 'v1', undefined, stores);
    await installed(h);
    let wait: Promise<unknown> = Promise.resolve();
    h.listeners.get('activate')?.({ waitUntil: (p: Promise<unknown>) => (wait = p) });
    await wait;
    expect([...h.stores.keys()].sort()).toEqual([
      'pushkara-app-v1',
      'pushkara-data-v1',
      'unrelated-cache',
    ]);
  });

  it('skips waiting only on the SKIP_WAITING message', () => {
    const h = load(PRECACHE);
    h.listeners.get('message')?.({ data: { type: 'OTHER' } });
    expect(h.skipped).toEqual([]);
    h.listeners.get('message')?.({ data: { type: 'SKIP_WAITING' } });
    expect(h.skipped).toEqual([true]);
  });
});

describe('offline map', () => {
  it('plans the map files, percent-encoded, without licence text, outside the precache', () => {
    const plan = planPrecache([
      'index.html',
      'maps/godavari.pmtiles',
      'maps/places.json',
      'maps/fonts/Noto Sans Regular/0-255.pbf',
      'maps/fonts/OFL.txt',
    ]);
    expect(plan.map).toEqual([
      '/maps/fonts/Noto%20Sans%20Regular/0-255.pbf',
      '/maps/godavari.pmtiles',
      '/maps/places.json',
    ]);
    expect(plan.precache).toEqual(['/']);
  });

  const MAP = ['/maps/godavari.pmtiles', '/maps/fonts/Noto%20Sans%20Regular/0-255.pbf'];
  const OPTIONAL = ['/fonts/opt.woff', '/assets/LiveMap-1.js', '/assets/LiveMap-1.css'];
  const fresh = () => load(['/'], 'v1', () => new Response('0123456789'), new Map(), MAP, OPTIONAL);

  async function command(h: Harness, type: string): Promise<unknown> {
    let reply: unknown;
    let wait: Promise<unknown> = Promise.resolve();
    h.listeners.get('message')?.({
      data: { type },
      ports: [{ postMessage: (value: unknown) => (reply = value) }],
      waitUntil: (p: Promise<unknown>) => (wait = p),
    });
    await wait;
    return reply;
  }

  it('is not saved until asked, and is never fetched at install', async () => {
    const h = fresh();
    await installed(h);
    expect(h.fetched.some((url) => url.includes('/maps/'))).toBe(false);
    expect(await command(h, 'MAP_STATUS')).toEqual({ ready: false });
  });

  it('saves the map files and the map screen code, then reports saved', async () => {
    const h = fresh();
    await installed(h);
    expect(await command(h, 'MAP_DOWNLOAD')).toEqual({ ready: true });
    expect([...(h.stores.get('pushkara-map-m1')?.keys() ?? [])].sort()).toEqual(
      [...MAP, '/__map-saved__'].sort(),
    );
    const app = h.stores.get('pushkara-app-v1');
    expect(app?.has('/assets/LiveMap-1.js')).toBe(true);
    expect(app?.has('/assets/LiveMap-1.css')).toBe(true);
    expect(app?.has('/fonts/opt.woff')).toBe(false);
    expect(await command(h, 'MAP_STATUS')).toEqual({ ready: true });
  });

  it('does not report saved when a file fails, and writes no marker', async () => {
    const h = load(
      ['/'],
      'v1',
      (url) => (url.endsWith('.pbf') ? new Response('no', { status: 500 }) : new Response('x')),
      new Map(),
      MAP,
      OPTIONAL,
    );
    await installed(h);
    expect(await command(h, 'MAP_DOWNLOAD')).toEqual({ ready: false });
    expect(await command(h, 'MAP_STATUS')).toEqual({ ready: false });
  });

  it('serves a saved file from the saved copy, including a byte range', async () => {
    const h = fresh();
    await installed(h);
    await command(h, 'MAP_DOWNLOAD');
    const before = h.fetched.length;

    const slice = fetchEvent('https://app.test/maps/godavari.pmtiles', {
      headers: { Range: 'bytes=2-4' },
    });
    h.listeners.get('fetch')?.(slice.event);
    const part = await slice.result();
    expect(part?.status).toBe(206);
    expect(await part?.text()).toBe('234');
    expect(part?.headers.get('Content-Range')).toBe('bytes 2-4/10');

    const open = fetchEvent('https://app.test/maps/godavari.pmtiles', {
      headers: { Range: 'bytes=7-' },
    });
    h.listeners.get('fetch')?.(open.event);
    expect(await (await open.result())?.text()).toBe('789');

    const past = fetchEvent('https://app.test/maps/godavari.pmtiles', {
      headers: { Range: 'bytes=50-60' },
    });
    h.listeners.get('fetch')?.(past.event);
    expect((await past.result())?.status).toBe(416);

    const glyph = fetchEvent('https://app.test/maps/fonts/Noto%20Sans%20Regular/0-255.pbf');
    h.listeners.get('fetch')?.(glyph.event);
    expect(await (await glyph.result())?.text()).toBe('0123456789');
    expect(h.fetched.length).toBe(before);
  });

  it('uses the network for map files that are not saved, and ignores other /maps paths', async () => {
    const h = fresh();
    await installed(h);
    const live = fetchEvent('https://app.test/maps/godavari.pmtiles', {
      headers: { Range: 'bytes=0-6' },
    });
    h.listeners.get('fetch')?.(live.event);
    expect(await (await live.result())?.text()).toBe('0123456789');
    const other = fetchEvent('https://app.test/maps/secret.json');
    h.listeners.get('fetch')?.(other.event);
    expect(other.result()).toBeNull();
  });

  it('drops older map caches on activate and ignores unknown or portless commands', async () => {
    const stores = new Map<string, Map<string, Response>>([
      ['pushkara-map-m0', new Map()],
      ['unrelated-cache', new Map()],
    ]);
    const h = load(['/'], 'v1', undefined, stores, MAP, OPTIONAL);
    await installed(h);
    let wait: Promise<unknown> = Promise.resolve();
    h.listeners.get('activate')?.({ waitUntil: (p: Promise<unknown>) => (wait = p) });
    await wait;
    expect([...h.stores.keys()].sort()).toEqual([
      'pushkara-app-v1',
      'pushkara-data-v1',
      'unrelated-cache',
    ]);
    expect(await command(h, 'CACHE_URL')).toBeUndefined();
    h.listeners.get('message')?.({ data: { type: 'MAP_DOWNLOAD' }, ports: [] });
    expect(h.fetched.some((url) => url.includes('/maps/'))).toBe(false);
  });
});

describe('saved copy of the public lists', () => {
  const HELPLINES = 'https://app.test/api/public/content/helplines';
  const SAVED = '/api/public/content/helplines';

  function start() {
    const server = { status: 200, body: 'one', down: false };
    const h = load(['/'], 'v1', (url) => {
      if (!url.includes('/api/')) return new Response('x');
      if (server.down) throw new Error('offline');
      return new Response(server.body, { status: server.status });
    });
    return { h, server };
  }

  async function ask(h: Harness): Promise<Response | undefined> {
    const item = fetchEvent(HELPLINES);
    h.listeners.get('fetch')?.(item.event);
    return (await item.result()) ?? undefined;
  }

  it('saves exactly three public lists at install and nothing else under /api', async () => {
    const { h } = start();
    await installed(h);
    expect([...(h.stores.get('pushkara-data-v1')?.keys() ?? [])].sort()).toEqual([
      '/api/public/content/ghats',
      '/api/public/content/help-points',
      SAVED,
    ]);
    for (const url of [
      'https://app.test/api/public/content/updates',
      'https://app.test/api/v1/groups',
      'https://app.test/api/v1/partners/me',
      'https://app.test/api/auth/session',
      HELPLINES + '?x=1',
    ]) {
      const item = fetchEvent(url);
      h.listeners.get('fetch')?.(item.event);
      expect(item.result(), url).toBeNull();
    }
  });

  it('installs even when the lists cannot be fetched', async () => {
    const { h, server } = start();
    server.down = true;
    await installed(h);
    await expect(ask(h)).rejects.toThrow('offline');
  });

  it('asks the server first and marks only the saved answer', async () => {
    const { h, server } = start();
    await installed(h);
    server.body = 'two';
    const live = await ask(h);
    expect(await live?.text()).toBe('two');
    expect(live?.headers.has('X-Saved-Copy')).toBe(false);
    server.down = true;
    const saved = await ask(h);
    expect(await saved?.clone().text()).toBe('two');
    expect(Number.isNaN(Date.parse(saved?.headers.get('X-Saved-Copy') ?? ''))).toBe(false);
  });

  it.each([429, 500, 503])(
    'answers from the saved copy when the server says %i',
    async (status) => {
      const { h, server } = start();
      await installed(h);
      Object.assign(server, { status, body: 'error' });
      expect(await (await ask(h))?.text()).toBe('one');
    },
  );

  it('removes the saved copy when the list is withdrawn', async () => {
    const { h, server } = start();
    await installed(h);
    server.status = 404;
    expect((await ask(h))?.status).toBe(404);
    expect(h.stores.get('pushkara-data-v1')?.has(SAVED)).toBe(false);
  });

  it('keeps the saved copy across an app update', async () => {
    const stores = new Map<string, Map<string, Response>>([
      ['pushkara-data-v1', new Map([[SAVED, new Response('kept')]])],
    ]);
    const h = load(['/'], 'v2', undefined, stores);
    let wait: Promise<unknown> = Promise.resolve();
    h.listeners.get('activate')?.({ waitUntil: (p: Promise<unknown>) => (wait = p) });
    await wait;
    expect(stores.has('pushkara-data-v1')).toBe(true);
  });
});

describe('push notifications and CMS offline cache', () => {
  it('caches /api/public/cms/notices on fetch and serves saved copy offline', async () => {
    let down = false;
    const h = load(['/'], 'v1', (url) => {
      if (url.endsWith('/api/public/cms/notices')) {
        if (down) throw new Error('offline');
        return new Response('{"kind":"notices","items":[]}', { status: 200 });
      }
      return new Response('x', { status: 200 });
    });
    await installed(h);
    const live = fetchEvent('https://app.test/api/public/cms/notices');
    h.listeners.get('fetch')?.(live.event);
    expect(await (await live.result())?.text()).toBe('{"kind":"notices","items":[]}');

    down = true;
    const offline = fetchEvent('https://app.test/api/public/cms/notices');
    h.listeners.get('fetch')?.(offline.event);
    const offlineRes = await offline.result();
    expect(await offlineRes?.text()).toBe('{"kind":"notices","items":[]}');
    expect(offlineRes?.headers.has('X-Saved-Copy')).toBe(true);
  });

  it('handles empty partner push and alert payload push + notificationclick', async () => {
    const listeners = new Map<string, (event: unknown) => void>();
    const notifications: Array<{ title: string; options: Record<string, unknown> }> = [];
    const opened: string[] = [];
    const sandbox = {
      self: {
        location: { origin: 'https://app.test' },
        addEventListener: (type: string, fn: (event: unknown) => void) => listeners.set(type, fn),
        skipWaiting: () => Promise.resolve(),
        registration: {
          showNotification: (title: string, options: Record<string, unknown>) => {
            notifications.push({ title, options });
            return Promise.resolve();
          },
        },
        clients: {
          claim: () => Promise.resolve(),
          matchAll: () => Promise.resolve([]),
          openWindow: (url: string) => {
            opened.push(url);
            return Promise.resolve(null);
          },
        },
      },
      caches: {
        open: () => Promise.resolve({}),
        keys: () => Promise.resolve([]),
        delete: () => Promise.resolve(true),
      },
      fetch,
      Request,
      Response,
      Headers,
      Date,
      setTimeout,
      clearTimeout,
      URL,
      Set,
      Promise,
      Error,
    };
    const source = renderServiceWorker(
      TEMPLATE,
      { precache: ['/'], optional: [], map: [] },
      'v1',
      'm1',
    );
    runInContext(source, createContext(sandbox));

    let p1: Promise<unknown> = Promise.resolve();
    listeners.get('push')?.({ data: null, waitUntil: (p: Promise<unknown>) => (p1 = p) });
    await p1;
    expect(notifications[0]).toMatchObject({
      title: 'Pushkara Mitra',
      options: { body: 'A new request is waiting.', tag: 'partner-nudge' },
    });

    let p2: Promise<unknown> = Promise.resolve();
    listeners.get('push')?.({
      data: {
        json: () => ({
          title: 'Severe Alert',
          body: 'Heavy rain',
          url: '/#/alerts',
          severity: 'severe',
        }),
      },
      waitUntil: (p: Promise<unknown>) => (p2 = p),
    });
    await p2;
    expect(notifications[1]).toMatchObject({
      title: 'Severe Alert',
      options: { body: 'Heavy rain', tag: 'pushkara-alert', data: { url: '/#/alerts' } },
    });

    let c1: Promise<unknown> = Promise.resolve();
    listeners.get('notificationclick')?.({
      notification: { close: () => undefined, tag: 'pushkara-alert', data: { url: '/#/alerts' } },
      waitUntil: (p: Promise<unknown>) => (c1 = p),
    });
    await c1;
    expect(opened).toEqual(['/#/alerts']);
  });
});
