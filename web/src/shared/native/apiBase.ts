import { API_BASE, NATIVE_APP } from '../flags/flags';

/**
 * Paths the Worker serves: its API only. The map files (/maps/) are bundled inside the app, so
 * they load from the app itself, offline, and MapLibre's worker thread needs no cross-origin rule.
 */
const WORKER_PATHS: readonly string[] = ['/api/'];

/**
 * In the Android app the page is served from the app itself (https://localhost), so a relative
 * `/api/...` request must go to the Worker instead. This turns relative API paths into absolute ones
 * for one fixed, build-time origin. Nothing is read from the page, storage or the network, and only
 * paths under /api/ are changed, so any other request keeps its own address.
 */
export function withApiBase(input: string, base: string): string {
  if (base === '' || !WORKER_PATHS.some((prefix) => input.startsWith(prefix))) return input;
  return `${base}${input}`;
}

/** Wrap fetch once at start-up in the native build. No effect in the web build. */
export function installApiBase(
  target: { fetch: typeof fetch } = globalThis,
  base: string = API_BASE,
  native: boolean = NATIVE_APP,
): void {
  if (!native || base === '') return;
  const original = target.fetch.bind(target);
  target.fetch = (input, init) =>
    original(typeof input === 'string' ? withApiBase(input, base) : input, init);
}
