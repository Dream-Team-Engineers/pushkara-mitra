import type { TravelMode } from './fixtures';
import type { MessageKey } from '../i18n/i18n';

/**
 * Sourced facts for the Travel guide (OQ-055, NEEDS REVIEW). Every fact names its source and the
 * date it was read. No fare, timetable or schedule appears here: those are on the operator's site.
 */
export type GuideMode = TravelMode | 'road';

export interface GuideFact {
  readonly mode: GuideMode;
  readonly textKey: MessageKey;
  /** Short chip shown beside the fact, not translated (numbers and codes only). */
  readonly chip: string | null;
  readonly source: string;
  readonly sourceUrl: string;
  readonly retrieved: string;
  /** Date the source page says it was last updated, when it says one. */
  readonly sourceUpdated: string | null;
}

const DISTRICT = 'East Godavari district website, How to Reach';
const DISTRICT_URL = 'https://eastgodavari.ap.gov.in/how-to-reach/';

export const GUIDE_FACTS: readonly GuideFact[] = [
  {
    mode: 'flight',
    textKey: 'travel.guide.air.fact',
    chip: '≈15 km',
    source: DISTRICT,
    sourceUrl: DISTRICT_URL,
    retrieved: '2026-12-04',
    sourceUpdated: '2019-05-28',
  },
  {
    mode: 'train',
    textKey: 'travel.guide.rail.fact',
    chip: 'RJY',
    source: DISTRICT,
    sourceUrl: DISTRICT_URL,
    retrieved: '2026-12-04',
    sourceUpdated: '2019-05-28',
  },
  {
    mode: 'bus',
    textKey: 'travel.guide.bus.fact',
    chip: null,
    source: 'APSRTC',
    sourceUrl: 'https://www.apsrtconline.in/',
    retrieved: '2026-12-04',
    sourceUpdated: null,
  },
  {
    mode: 'road',
    textKey: 'travel.guide.road.fact',
    chip: 'Kakinada 65 km',
    source: DISTRICT,
    sourceUrl: DISTRICT_URL,
    retrieved: '2026-12-04',
    sourceUpdated: '2019-05-28',
  },
];

export const GUIDE_MODES: readonly GuideMode[] = ['train', 'bus', 'flight', 'road'];
