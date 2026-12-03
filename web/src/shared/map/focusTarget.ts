import { signal } from '@preact/signals';

/**
 * One-shot in-app map pin focus (held in memory only, never persisted or sent).
 * Lets Stay, Travel and Ghat cards open a real place right inside `#/map` instead of kicking the
 * reader out to an external map hyperlink.
 */
export interface MapFocus {
  readonly id: string;
  readonly name: string;
  readonly subtitle: string;
  readonly lat: number;
  readonly lng: number;
}

export const mapFocus = signal<MapFocus | null>(null);
