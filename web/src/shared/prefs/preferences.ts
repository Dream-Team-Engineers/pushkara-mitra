import { isLocale, type Locale } from '../i18n/i18n';

/**
 * The only browser storage the app may use: language, theme and colour (docs/compliance/data-inventory.md).
 * Values are validated on read, storage failures are ignored, and nothing else is ever stored.
 * tests/guards/frontend-privacy.test.ts allows storage in this file only.
 */
export const THEMES = ['light', 'dark', 'outdoor'] as const;
export type Theme = (typeof THEMES)[number];

export const LOCALE_KEY = 'pm.locale';
export const THEME_KEY = 'pm.theme';
export const ACCENT_KEY = 'pm.accent';

/** Colour choices (owner request 2026-11-23). Green is the default. */
export const ACCENTS = ['green', 'saffron', 'blue', 'gold'] as const;
export type Accent = (typeof ACCENTS)[number];

export function isAccent(value: unknown): value is Accent {
  return typeof value === 'string' && (ACCENTS as readonly string[]).includes(value);
}

export interface PreferenceStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface Preferences {
  readonly locale: Locale | null;
  readonly theme: Theme | null;
  readonly accent: Accent | null;
}

export function isTheme(value: unknown): value is Theme {
  return typeof value === 'string' && (THEMES as readonly string[]).includes(value);
}

export function browserStore(): PreferenceStore | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

export function readPreferences(store: PreferenceStore | undefined): Preferences {
  try {
    const storedLocale = store?.getItem(LOCALE_KEY) ?? null;
    const storedTheme = store?.getItem(THEME_KEY) ?? null;
    const storedAccent = store?.getItem(ACCENT_KEY) ?? null;
    return {
      locale: isLocale(storedLocale) ? storedLocale : null,
      theme: isTheme(storedTheme) ? storedTheme : null,
      accent: isAccent(storedAccent) ? storedAccent : null,
    };
  } catch {
    return { locale: null, theme: null, accent: null };
  }
}

export function writePreference(
  store: PreferenceStore | undefined,
  key: typeof LOCALE_KEY | typeof THEME_KEY | typeof ACCENT_KEY,
  value: Locale | Theme | Accent,
): void {
  try {
    store?.setItem(key, value);
  } catch {
    // Storage may be full, blocked or private; the choice still applies for this visit.
  }
}

/**
 * Favourite ghats (owner request 2026-11-24): a short list of ghat ids, on this device only, so the
 * ghats the person cares about are shown first. Ids only: no position, no name, no account. Never
 * sent to a server. Values are validated on read.
 */
export const FAVOURITES_KEY = 'pm.favs';
export const MAX_FAVOURITES = 30;
const GHAT_ID = /^[a-z0-9][a-z0-9/-]{0,63}$/;

/** Bookmarked stays: ids only, on this device only, with the same limit and checks. */
export const SAVED_STAYS_KEY = 'pm.stays';
type IdListKey = typeof FAVOURITES_KEY | typeof SAVED_STAYS_KEY;

export function readFavourites(
  store: PreferenceStore | undefined,
  key: IdListKey = FAVOURITES_KEY,
): readonly string[] {
  try {
    const raw = store?.getItem(key) ?? null;
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const ids = parsed.filter((id): id is string => typeof id === 'string' && GHAT_ID.test(id));
    return [...new Set(ids)].slice(0, MAX_FAVOURITES);
  } catch {
    return [];
  }
}

export function writeFavourites(
  store: PreferenceStore | undefined,
  ids: readonly string[],
  key: IdListKey = FAVOURITES_KEY,
): void {
  try {
    store?.setItem(key, JSON.stringify(ids.slice(0, MAX_FAVOURITES)));
  } catch {
    // Storage may be full, blocked or private; the favourites still apply for this visit.
  }
}

/**
 * Group cover (owner request 2026-12-09): which of the app's own bundled cover pictures the person
 * picked for the group screen. One id from a fixed list, on this device only. No photo is uploaded,
 * nothing is sent to a server, and any other stored value is ignored on read.
 */
export const COVER_KEY = 'pm.cover';
export const COVERS = ['sunset', 'river', 'bridge', 'temple'] as const;
export type Cover = (typeof COVERS)[number];

export function isCover(value: unknown): value is Cover {
  return typeof value === 'string' && (COVERS as readonly string[]).includes(value);
}

export function readCover(store: PreferenceStore | undefined): Cover | null {
  try {
    const stored = store?.getItem(COVER_KEY) ?? null;
    return isCover(stored) ? stored : null;
  } catch {
    return null;
  }
}

export function writeCover(store: PreferenceStore | undefined, cover: Cover): void {
  try {
    store?.setItem(COVER_KEY, cover);
  } catch {
    // Storage may be full, blocked or private; the cover still applies for this visit.
  }
}
