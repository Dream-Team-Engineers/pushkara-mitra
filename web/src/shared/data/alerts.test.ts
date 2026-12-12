import { describe, expect, it } from 'vitest';
import { activeAlerts, fetchAlerts, isAlertItem } from './alerts';

const ALERT = {
  id: 'cap-1',
  title: 'Lightning likely in parts of East Godavari',
  source: 'Andhra Pradesh SDMA (NDMA SACHET)',
  url: 'https://sachet.ndma.gov.in/cap/1.xml',
  issuedAt: '2026-11-30T10:00:00.000Z',
};

const reply =
  (status: number, body: unknown): typeof fetch =>
  () =>
    Promise.resolve(Response.json(body, { status }));

describe('alerts client', () => {
  it('validates alert items strictly', () => {
    expect(isAlertItem(ALERT)).toBe(true);
    expect(isAlertItem({ ...ALERT, url: 'http://sachet.ndma.gov.in/1.xml' })).toBe(false);
    expect(isAlertItem({ ...ALERT, title: '' })).toBe(false);
    expect(isAlertItem({ ...ALERT, issuedAt: 'bad-date' })).toBe(false);
    expect(isAlertItem(null)).toBe(false);
  });

  it('returns valid alerts, null on 404, and throws on invalid responses', async () => {
    expect(await fetchAlerts(reply(200, { items: [ALERT] }))).toEqual([ALERT]);
    expect(await fetchAlerts(reply(200, { items: [] }))).toEqual([]);
    expect(await fetchAlerts(reply(404, {}))).toBeNull();
    await expect(
      fetchAlerts(reply(200, { items: [{ ...ALERT, url: 'javascript:alert(1)' }] })),
    ).rejects.toThrow();
    await expect(fetchAlerts(reply(503, {}))).rejects.toThrow();
  });

  it('checks the optional details and refuses unknown values', () => {
    const full = {
      ...ALERT,
      severity: 'severe',
      area: 'East Godavari',
      description: 'Thunderstorm with lightning',
      instruction: 'Stay away from the river bank',
      expiresAt: '2026-11-30T16:00:00.000Z',
    };
    expect(isAlertItem(full)).toBe(true);
    expect(isAlertItem({ ...full, severity: 'catastrophic' })).toBe(false);
    expect(isAlertItem({ ...full, area: '' })).toBe(false);
    expect(isAlertItem({ ...full, instruction: 42 })).toBe(false);
    expect(isAlertItem({ ...full, expiresAt: 'soon' })).toBe(false);
  });

  it('drops an alert once its own expiry has passed', () => {
    const lasting = { ...ALERT, id: 'a', expiresAt: '2026-11-30T16:00:00.000Z' };
    const open = { ...ALERT, id: 'b' };
    const before = Date.parse('2026-11-30T15:59:00.000Z');
    const after = Date.parse('2026-11-30T16:00:00.000Z');
    expect(activeAlerts([lasting, open], before)).toEqual([lasting, open]);
    expect(activeAlerts([lasting, open], after)).toEqual([open]);
  });
});
