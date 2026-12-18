import { hrefFor } from '../../app/router';
import { ROOM_PLACES } from '../data/roomPlaces';
import { t, type MessageKey } from '../i18n/i18n';
import type { RoomRow } from './roomClient';

/**
 * Builds a room's name from its keys, in the person's language (ADR 0025): theme, where, number,
 * for example "Car pool · Hyderabad · 2". Nothing typed by anyone is part of a name.
 */
export function roomName(
  room: Pick<RoomRow, 'theme' | 'anchorKind' | 'anchorId' | 'seq'>,
  ghatName: (id: string) => string | null,
): string {
  return [
    t(`rooms.theme.${room.theme}`),
    anchorName(room.anchorKind, room.anchorId, ghatName),
    String(room.seq),
  ].join(' · ');
}

export function anchorName(
  kind: RoomRow['anchorKind'],
  id: string,
  ghatName: (id: string) => string | null,
): string {
  if (kind === 'event') return t('rooms.anchor.event');
  if (kind === 'ghat') return ghatName(id) ?? id;
  return (ROOM_PLACES as readonly string[]).includes(id)
    ? t(`rooms.place.${id === 'other-india' ? 'otherIndia' : id}` as MessageKey)
    : id;
}

/** The message a member sends to friends and family: name, code and how to join. */
export function roomShareText(name: string, code: string): string {
  return t('rooms.shareText', {
    name,
    code,
    url: `${typeof window === 'undefined' ? '' : window.location.origin}/${hrefFor('group')}`,
  });
}
