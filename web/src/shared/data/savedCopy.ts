/**
 * Marks data that came from the service worker's saved copy instead of the server, with the time it
 * was saved, so screens show it as possibly out of date. Held in memory only.
 */
const savedTimes = new WeakMap<object, number>();

export function markSaved(data: object, savedAt: number): void {
  savedTimes.set(data, savedAt);
}

/** When the data was saved on this phone, or undefined when it came from the server just now. */
export function savedAtOf(data: unknown): number | undefined {
  return typeof data === 'object' && data !== null ? savedTimes.get(data) : undefined;
}
