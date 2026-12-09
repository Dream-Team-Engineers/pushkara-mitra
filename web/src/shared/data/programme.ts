import { SHOW_SAMPLES } from '../flags/flags';

/**
 * Dated programme of Godavari Pushkaralu 2027 (26 Jun to 7 Jul 2027, IST). No official schedule is
 * published yet, so the entries below are labelled samples: they show in the staging build only
 * (OQ-044) and nothing here is presented as official. NEEDS REVIEW: replace with the organisers'
 * schedule and add the source before `verified` is set to true (see docs/decisions/OPEN_QUESTIONS.md).
 */
export type ProgrammeKind = 'event' | 'ritual';

export interface ProgrammeItem {
  readonly id: string;
  readonly kind: ProgrammeKind;
  /** Calendar day in India, YYYY-MM-DD. */
  readonly date: string;
  /** Start time in India, HH:mm (24 hour). */
  readonly time: string;
  readonly title: string;
  readonly venue: string;
  /** True only once an official source is recorded. */
  readonly verified: boolean;
}

const sample = (
  id: string,
  kind: ProgrammeKind,
  date: string,
  time: string,
  title: string,
  venue: string,
): ProgrammeItem => ({ id, kind, date, time, title, venue, verified: false });

const SAMPLES: readonly ProgrammeItem[] = [
  sample('p1', 'ritual', '2027-06-26', '05:30', '[Sample] First Pushkara snanam', '[Ghat]'),
  sample('p2', 'event', '2027-06-26', '10:00', '[Sample] Inauguration', '[Venue]'),
  sample('p3', 'ritual', '2027-06-26', '18:30', '[Sample] Godavari harathi', '[Ghat]'),
  sample('p4', 'ritual', '2027-06-27', '05:30', '[Sample] Pushkara snanam', '[Ghat]'),
  sample('p5', 'event', '2027-06-27', '17:00', '[Sample] Classical dance evening', '[Venue]'),
  sample('p6', 'ritual', '2027-06-28', '06:00', '[Sample] Pitru tarpanam', '[Ghat]'),
  sample('p7', 'event', '2027-06-28', '18:00', '[Sample] Folk music programme', '[Venue]'),
  sample('p8', 'ritual', '2027-06-28', '19:00', '[Sample] Godavari harathi', '[Ghat]'),
  sample('p9', 'event', '2027-07-07', '17:00', '[Sample] Closing ceremony', '[Venue]'),
  sample('p10', 'ritual', '2027-07-07', '18:30', '[Sample] Concluding harathi', '[Ghat]'),
];

export const PROGRAMME: readonly ProgrammeItem[] = SHOW_SAMPLES ? SAMPLES : [];

const IST = 'Asia/Kolkata';

/** The calendar day in India for a timestamp, YYYY-MM-DD. */
export function indiaDay(at: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: IST }).format(at);
}

/** The start of the item as a timestamp (IST has no daylight saving). */
export function startOf(item: ProgrammeItem): number {
  return Date.parse(`${item.date}T${item.time}:00+05:30`);
}

export function ofKind(items: readonly ProgrammeItem[], kind: ProgrammeKind): ProgrammeItem[] {
  return items.filter((item) => item.kind === kind);
}

/** Items in date then time order. */
export function sorted(items: readonly ProgrammeItem[]): ProgrammeItem[] {
  return [...items].sort((a, b) => startOf(a) - startOf(b));
}

export interface ProgrammeDay {
  readonly date: string;
  readonly items: readonly ProgrammeItem[];
}

/** Groups by calendar day, days and items both in time order. */
export function groupByDay(items: readonly ProgrammeItem[]): ProgrammeDay[] {
  const days: { date: string; items: ProgrammeItem[] }[] = [];
  for (const item of sorted(items)) {
    const last = days[days.length - 1];
    if (last?.date === item.date) last.items.push(item);
    else days.push({ date: item.date, items: [item] });
  }
  return days;
}

/** Everything happening on the given day in India. */
export function onDay(items: readonly ProgrammeItem[], day: string): ProgrammeItem[] {
  return sorted(items.filter((item) => item.date === day));
}

/** The first day on or after `day` that has anything on it. */
export function nextDay(items: readonly ProgrammeItem[], day: string): ProgrammeDay | null {
  return groupByDay(items).find((entry) => entry.date >= day) ?? null;
}
