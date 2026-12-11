import { describe, expect, it } from 'vitest';
import {
  computePanchang,
  lahiriAyanamsa,
  lunarTropicalLongitude,
  solarTropicalLongitude,
  sunTimesIst,
  to12Hour,
} from './panchang';

describe('12-hour times', () => {
  it('handles midnight, noon and the afternoon', () => {
    expect(['00:05', '06:20', '12:00', '17:29', '23:59'].map(to12Hour)).toEqual(
      ['12:05 AM', '6:20 AM', '12:00 PM', '5:29 PM', '11:59 PM'].map((s) =>
        s.replace(' ', '\u00a0'),
      ),
    );
  });
});

describe('offline Panchangam calculator (Rajamahendravaram)', () => {
  it('computes accurate sunrise and sunset across seasons', () => {
    // Late December (short day ~06:28–17:34 IST)
    const dec = sunTimesIst(2026, 12, 21);
    expect(dec.sunriseMin / 60).toBeGreaterThan(6.2);
    expect(dec.sunriseMin / 60).toBeLessThan(6.7);
    expect(dec.sunsetMin / 60).toBeGreaterThan(17.2);
    expect(dec.sunsetMin / 60).toBeLessThan(17.8);

    // Late June (long day ~05:25–18:38 IST)
    const jun = sunTimesIst(2027, 6, 21);
    expect(jun.sunriseMin / 60).toBeGreaterThan(5.2);
    expect(jun.sunriseMin / 60).toBeLessThan(5.7);
    expect(jun.sunsetMin / 60).toBeGreaterThan(18.3);
    expect(jun.sunsetMin / 60).toBeLessThan(18.9);
  });

  it('produces valid HH:MM windows and non-empty fields in te, en, hi', () => {
    const pushkaraluDay = Date.UTC(2027, 6, 15, 4, 0, 0);
    for (const lang of ['te', 'en', 'hi'] as const) {
      const p = computePanchang(pushkaraluDay, lang);
      expect(p.dateIso).toBe('2027-07-15');
      expect(p.sunrise).toMatch(/^\d{2}:\d{2}$/);
      expect(p.sunset).toMatch(/^\d{2}:\d{2}$/);
      expect(p.rahuKalam.start).toMatch(/^\d{2}:\d{2}$/);
      expect(p.brahmaMuhurta.start).toMatch(/^\d{2}:\d{2}$/);
      expect(p.tithi.length).toBeGreaterThan(0);
      expect(p.nakshatra.length).toBeGreaterThan(0);
      expect(p.yoga.length).toBeGreaterThan(0);
      expect(p.karana.length).toBeGreaterThan(0);
    }
  });

  it('advances tithi and nakshatra consistently across consecutive days', () => {
    const day1 = computePanchang(Date.UTC(2027, 6, 15, 6, 0, 0), 'en');
    const day2 = computePanchang(Date.UTC(2027, 6, 16, 6, 0, 0), 'en');
    const day4 = computePanchang(Date.UTC(2027, 6, 18, 6, 0, 0), 'en');
    expect(day1.vara).toBe('Thursday');
    expect(day2.vara).toBe('Friday');
    expect(day1.tithi).not.toBe(day2.tithi);
    expect(day1.nakshatra).not.toBe(day4.nakshatra);
  });
});

/**
 * Reference: Rashtriya Panchang (Positional Astronomy Centre, Government of India), Telugu edition,
 * Saka 1948, printed pages 70-71, 11-20 December 2026. Retrieved 2026-12-11 from
 * https://packolkata.imd.gov.in/download/TeluguRP2627.zip. Values were read by eye from the pages;
 * NEEDS REVIEW by a second reader. Each row: day, tithi and its end, nakshatra and its end, yoga,
 * karana. Ends are IST; hours above 24 are the next day; null runs past the next sunrise.
 */
const REFERENCE = [
  [11, 'Dwitiya', '11:24', 'Purva Ashadha', '27:05', 'Ganda', 'Kaulava'],
  [12, 'Tritiya', '14:07', 'Uttara Ashadha', '30:12', 'Vriddhi', 'Garaja'],
  [13, 'Chaturthi', '16:48', 'Shravana', null, 'Dhruva', 'Vishti'],
  [14, 'Panchami', '19:17', 'Shravana', '9:13', 'Vyaghata', 'Balava'],
  [15, 'Shashthi', '21:20', 'Dhanishta', '11:53', 'Harshana', 'Kaulava'],
  [16, 'Saptami', '22:46', 'Shatabhisha', '14:03', 'Vajra', 'Garaja'],
  [17, 'Ashtami', '23:26', 'Purva Bhadrapada', '15:31', 'Siddhi', 'Vishti'],
  [18, 'Navami', '23:15', 'Uttara Bhadrapada', '16:10', 'Vyatipata', 'Balava'],
  [19, 'Dashami', '22:10', 'Revati', '15:58', 'Variyana', 'Taitila'],
  [20, 'Ekadashi', '20:15', 'Ashwini', '14:56', 'Parigha', 'Vanija'],
] as const;

const TOLERANCE_MIN = 5;
const turn = (degrees: number): number => ((degrees % 360) + 360) % 360;

function indexAt(element: 'tithi' | 'nakshatra', utcMs: number): number {
  const jd = utcMs / 86_400_000 + 2440587.5;
  const moon = lunarTropicalLongitude(jd);
  return element === 'tithi'
    ? Math.floor(turn(moon - solarTropicalLongitude(jd).lon) / 12)
    : Math.floor(turn(moon - lahiriAyanamsa(jd)) / (360 / 27));
}

describe('Panchang against the Rashtriya Panchang', () => {
  it.each(REFERENCE)(
    '%i December 2026',
    (day, tithi, tithiEnd, nakshatra, nakshatraEnd, yoga, karana) => {
      const app = computePanchang(Date.UTC(2026, 11, day, 6, 0, 0), 'en');
      expect([app.tithi, app.nakshatra, app.yoga, app.karana]).toEqual([
        tithi,
        nakshatra,
        yoga,
        karana,
      ]);
      for (const [element, end] of [
        ['tithi', tithiEnd],
        ['nakshatra', nakshatraEnd],
      ] as const) {
        if (end === null) continue;
        const [hours = 0, minutes = 0] = end.split(':').map(Number);
        const endMs = Date.UTC(2026, 11, day, hours, minutes - 330);
        expect(indexAt(element, endMs - TOLERANCE_MIN * 60_000)).not.toBe(
          indexAt(element, endMs + TOLERANCE_MIN * 60_000),
        );
      }
    },
  );
});
