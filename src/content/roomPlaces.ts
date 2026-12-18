/**
 * Fixed lists behind chat room names (ADR 0025). A room is named from keys, never typed text, so no
 * name can carry abuse or a phone number. The app shows each key in the person's language.
 *
 * SAMPLE, NEEDS REVIEW (OQ-087): the places a pilgrim may say they travel from are a short starter
 * list of large cities, not an official list. The owner decides the final list (districts of Andhra
 * Pradesh and Telangana, other states) and GKM Raju checks the Telugu and Hindi names. The app's copy
 * is web/src/shared/data/roomPlaces.ts; a guard test keeps the two identical.
 */
export const ROOM_THEMES = ['travel', 'carpool', 'stay'] as const;
export type RoomTheme = (typeof ROOM_THEMES)[number];

export const ROOM_ANCHOR_KINDS = ['event', 'ghat', 'place'] as const;
export type RoomAnchorKind = (typeof ROOM_ANCHOR_KINDS)[number];

/** The one anchor for "the event as a whole". */
export const ROOM_EVENT_ID = 'godavari-pushkaralu-2027';

/** Where a pilgrim travels from. Order is the order shown. */
export const ROOM_PLACES: readonly string[] = [
  'hyderabad',
  'visakhapatnam',
  'vijayawada',
  'guntur',
  'tirupati',
  'rajahmundry',
  'kakinada',
  'warangal',
  'chennai',
  'bengaluru',
  'other-india',
];

/** Most people one room holds (owner decision 2026-12-17: 25, to avoid a crowd). */
export const ROOM_CAPACITY = 25;
/** A room place lasts this long, then the person leaves it automatically (NEEDS REVIEW, OQ-087). */
export const ROOM_MEMBERSHIP_SECONDS = 3 * 24 * 60 * 60;
