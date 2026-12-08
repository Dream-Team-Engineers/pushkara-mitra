import { describe, expect, it } from 'vitest';
import { computePanchang, sunTimesIst, to12Hour } from './panchang';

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
