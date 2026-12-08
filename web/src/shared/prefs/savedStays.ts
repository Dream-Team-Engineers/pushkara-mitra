import { signal } from '@preact/signals';
import {
  browserStore,
  MAX_FAVOURITES,
  readFavourites,
  SAVED_STAYS_KEY,
  writeFavourites,
} from './preferences';

/** Bookmarked stay ids, kept on this device only. Bookmarking never changes the ranking. */
export const savedStays = signal<readonly string[]>(
  readFavourites(browserStore(), SAVED_STAYS_KEY),
);

export function toggleSavedStay(id: string): void {
  const current = savedStays.value;
  const next = current.includes(id)
    ? current.filter((entry) => entry !== id)
    : [...current, id].slice(-MAX_FAVOURITES);
  savedStays.value = next;
  writeFavourites(browserStore(), next, SAVED_STAYS_KEY);
}
