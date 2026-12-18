/**
 * Fixed lists behind chat room names (ADR 0025). A room is named from keys, never typed text. This
 * is the app's copy of src/content/roomPlaces.ts; a guard test keeps the two identical.
 * SAMPLE, NEEDS REVIEW (OQ-087): the places list is a starter list the owner must finalise.
 */
export const ROOM_THEMES = ['travel', 'carpool', 'stay'] as const;
export type RoomTheme = (typeof ROOM_THEMES)[number];

export const ROOM_ANCHOR_KINDS = ['event', 'ghat', 'place'] as const;
export type RoomAnchorKind = (typeof ROOM_ANCHOR_KINDS)[number];

export const ROOM_EVENT_ID = 'godavari-pushkaralu-2027';

export const ROOM_PLACES = [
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
] as const;
export type RoomPlace = (typeof ROOM_PLACES)[number];

export const ROOM_CAPACITY = 25;
