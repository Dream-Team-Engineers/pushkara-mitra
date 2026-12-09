import { signal } from '@preact/signals';
import { browserStore, readCover, writeCover, type Cover } from './preferences';

/** The picture on the group screen, chosen from the app's own set and kept on this device only. */
export const groupCover = signal<Cover>(readCover(browserStore()) ?? 'sunset');

export function chooseCover(cover: Cover): void {
  groupCover.value = cover;
  writeCover(browserStore(), cover);
}
