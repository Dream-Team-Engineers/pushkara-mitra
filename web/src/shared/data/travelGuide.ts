import type { Locale, MessageKey } from '../i18n/i18n';

/**
 * Sourced facts for the Travel guide (OQ-055, NEEDS REVIEW). Every row names its sources and the
 * date they were read. No fare, timetable or frequency appears here unless an official page states
 * it; anything unconfirmed is shown as "Awaiting Official Announcement". Pilgrim location is never
 * used or stored by this screen.
 */
export type GuideMode = 'train' | 'bus' | 'flight' | 'road';

export interface GuideSource {
  readonly name: string;
  readonly url: string;
}

export interface GuideRow {
  readonly id: string;
  readonly mode: GuideMode;
  readonly textKey: MessageKey;
  /** Short badge (distance or code), not translated. Journey time and fare badges only when verified. */
  readonly distance: string | null;
  /** True when the row says a detail is still to be verified. */
  readonly awaiting: boolean;
  readonly sources: readonly GuideSource[];
  /** Date the agent read the sources. */
  readonly retrieved: string;
  /** Date the main source says it was last updated, when it says one. */
  readonly sourceUpdated: string | null;
}

const DISTRICT: GuideSource = {
  name: 'East Godavari district website',
  url: 'https://eastgodavari.ap.gov.in/how-to-reach/',
};
const INCREDIBLE: GuideSource = {
  name: 'Incredible India',
  url: 'https://www.incredibleindia.gov.in/en/andhra-pradesh/rajahmundry',
};
const WIKI_RJY: GuideSource = {
  name: 'Wikipedia: Rajahmundry railway station',
  url: 'https://en.wikipedia.org/wiki/Rajahmundry_railway_station',
};
const WIKI_GVN: GuideSource = {
  name: 'Wikipedia: Godavari railway station',
  url: 'https://en.wikipedia.org/wiki/Godavari_railway_station',
};
const APSRTC: GuideSource = { name: 'APSRTC', url: 'https://www.apsrtconline.in/' };
const WIKI_BUS: GuideSource = {
  name: 'Wikipedia: Rajamahendravaram bus station',
  url: 'https://en.wikipedia.org/wiki/Rajahmundry_bus_station',
};

const R = '2026-12-04';

export const GUIDE_ROWS: readonly GuideRow[] = [
  {
    id: 'rjy',
    mode: 'train',
    textKey: 'travel.guide.r.rjy',
    distance: 'RJY · ≈5 km',
    awaiting: false,
    sources: [WIKI_RJY, INCREDIBLE],
    retrieved: R,
    sourceUpdated: null,
  },
  {
    id: 'gvn',
    mode: 'train',
    textKey: 'travel.guide.r.gvn',
    distance: 'GVN',
    awaiting: false,
    sources: [WIKI_GVN],
    retrieved: R,
    sourceUpdated: null,
  },
  {
    id: 'bus-station',
    mode: 'bus',
    textKey: 'travel.guide.r.busStation',
    distance: null,
    // Name, operator and position agree on Wikipedia (17.0012, 81.7894) and OpenStreetMap
    // (17.00124, 81.78974); 2.5 km is the straight line to Pushkar Ghat. Not an official APSRTC
    // statement, and the Pushkaralu bus arrangements are still awaited, so it stays "awaiting".
    awaiting: true,
    sources: [WIKI_BUS, APSRTC],
    retrieved: '2026-12-12',
    sourceUpdated: null,
  },
  {
    id: 'bus-routes',
    mode: 'bus',
    textKey: 'travel.guide.r.busRoutes',
    distance: null,
    awaiting: false,
    sources: [INCREDIBLE],
    retrieved: R,
    sourceUpdated: null,
  },
  {
    id: 'rja',
    mode: 'flight',
    textKey: 'travel.guide.r.rja',
    distance: 'RJA · ≈15 km',
    awaiting: false,
    sources: [DISTRICT, INCREDIBLE],
    retrieved: R,
    sourceUpdated: '2019-05-28',
  },
  {
    id: 'vga',
    mode: 'flight',
    textKey: 'travel.guide.r.vga',
    distance: 'VGA',
    awaiting: false,
    sources: [INCREDIBLE],
    retrieved: R,
    sourceUpdated: null,
  },
  {
    id: 'road-nh',
    mode: 'road',
    textKey: 'travel.guide.r.roadNh',
    distance: 'Kakinada 65 km',
    awaiting: false,
    sources: [DISTRICT],
    retrieved: R,
    sourceUpdated: '2019-05-28',
  },
  {
    id: 'road-cities',
    mode: 'road',
    textKey: 'travel.guide.r.roadCities',
    distance: null,
    awaiting: true,
    sources: [],
    retrieved: R,
    sourceUpdated: null,
  },
];

export const GUIDE_MODES: readonly GuideMode[] = ['train', 'bus', 'flight', 'road'];

/**
 * Government shuttle details per ghat. `null` means no official 2027 announcement has been found,
 * and the screen shows "Awaiting Official Announcement". Fill a field only from an official source.
 */
export const SHUTTLE_FIELDS = [
  'boarding',
  'route',
  'time',
  'frequency',
  'fare',
  'dropoff',
  'walk',
] as const;
export type ShuttleField = (typeof SHUTTLE_FIELDS)[number];

export interface GhatShuttle {
  readonly id: string;
  readonly name: Readonly<Record<Locale, string>>;
  readonly details: Readonly<Record<ShuttleField, string | null>>;
}

const NONE: Readonly<Record<ShuttleField, string | null>> = {
  boarding: null,
  route: null,
  time: null,
  frequency: null,
  fare: null,
  dropoff: null,
  walk: null,
};

/** Ghat names as approved in the published ghat list (src/content/publishedContent.ts). */
export const GHAT_SHUTTLES: readonly GhatShuttle[] = [
  {
    id: 'pushkar-ghat',
    name: { en: 'Pushkar Ghat', te: 'పుష్కర్ ఘాట్', hi: 'पुष्कर घाट' },
    details: NONE,
  },
  {
    id: 'kotilingala-revu',
    name: { en: 'Kotilingala Revu', te: 'కోటిలింగాల రేవు', hi: 'कोटिलिंगाल रेवू' },
    details: NONE,
  },
  {
    id: 'gowthami-ghat',
    name: { en: 'Gowthami Ghat', te: 'గౌతమీ ఘాట్', hi: 'गौतमी घाट' },
    details: NONE,
  },
  {
    id: 'saraswati-ghat',
    name: { en: 'Saraswati Ghat', te: 'సరస్వతీ ఘాట్', hi: 'सरस्वती घाट' },
    details: NONE,
  },
  {
    id: 'tummalapalli-vari-revu',
    name: {
      en: 'Tummalapalli Vari Revu',
      te: 'తుమ్మలపల్లి వారి రేవు',
      hi: 'तुम्मलपल्लि वारि रेवू',
    },
    details: NONE,
  },
];
