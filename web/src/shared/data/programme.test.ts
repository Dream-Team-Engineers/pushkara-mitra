import { describe, expect, it } from 'vitest';
import {
  groupByDay,
  indiaDay,
  nextDay,
  ofKind,
  onDay,
  startOf,
  type ProgrammeItem,
} from './programme';

const item = (
  id: string,
  kind: ProgrammeItem['kind'],
  date: string,
  time: string,
): ProgrammeItem => ({
  id,
  kind,
  date,
  time,
  title: id,
  venue: 'v',
  verified: false,
});
const A = [
  item('b', 'ritual', '2027-06-27', '05:30'),
  item('a2', 'event', '2027-06-26', '18:00'),
  item('a1', 'ritual', '2027-06-26', '06:00'),
];

describe('programme', () => {
  it('groups by day, in date then time order', () => {
    const days = groupByDay(A);
    expect(days.map((d) => d.date)).toEqual(['2027-06-26', '2027-06-27']);
    expect(days[0]?.items.map((i) => i.id)).toEqual(['a1', 'a2']);
  });
  it('filters by kind and day', () => {
    expect(ofKind(A, 'event')).toHaveLength(1);
    expect(onDay(A, '2027-06-27').map((i) => i.id)).toEqual(['b']);
  });
  it('finds the next day with items', () => {
    expect(nextDay(A, '2026-12-09')?.date).toBe('2027-06-26');
    expect(nextDay(A, '2027-06-27')?.date).toBe('2027-06-27');
    expect(nextDay(A, '2027-07-01')).toBeNull();
  });
  it('uses India time for the day and the start', () => {
    expect(indiaDay(Date.parse('2027-06-26T19:00:00Z'))).toBe('2027-06-27');
    expect(startOf(A[2] as ProgrammeItem)).toBe(Date.parse('2027-06-26T00:30:00Z'));
  });
});
