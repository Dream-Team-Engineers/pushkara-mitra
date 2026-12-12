import { render } from 'preact-render-to-string';
import { afterEach, describe, expect, it } from 'vitest';
import type { AlertItem } from '../data/alerts';
import { LOCALES, setLocale, t } from '../i18n/i18n';
import { accessibilityIssues } from '../testing/html';
import { AlertBanner, AlertsEmpty } from './AlertBanner';

const ALERTS: readonly AlertItem[] = [
  {
    id: 'a1',
    title: 'Thunderstorm and lightning warning for East Godavari',
    source: 'Andhra Pradesh SDMA (NDMA SACHET)',
    url: 'https://sachet.ndma.gov.in/cap/a1.xml',
    issuedAt: '2026-11-30T10:00:00.000Z',
  },
  {
    id: 'a2',
    title: 'Heavy rainfall likely along Godavari basin',
    source: 'Andhra Pradesh SDMA (NDMA SACHET)',
    url: 'https://sachet.ndma.gov.in/cap/a2.xml',
    issuedAt: '2026-11-30T09:00:00.000Z',
  },
];

afterEach(async () => {
  await setLocale('te');
});

describe('AlertBanner', () => {
  it('renders nothing when alerts are null or empty', () => {
    expect(render(<AlertBanner alerts={null} />)).toBe('');
    expect(render(<AlertBanner alerts={[]} />)).toBe('');
  });

  it.each(LOCALES)('renders live alerts accessibly with attribution in %s', async (code) => {
    await setLocale(code);
    const html = render(<AlertBanner alerts={ALERTS} />);
    expect(html).toContain(t('alerts.heading'));
    expect(html).toContain(ALERTS[0]?.title);
    expect(html).toContain('Andhra Pradesh SDMA (NDMA SACHET)');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain(t('alerts.more', { count: 1 }));
    expect(html).toContain(t('alerts.note'));
    expect(accessibilityIssues(html)).toEqual([]);
  });

  it('shows severity, area, what to do and the bulletin link for one alert', async () => {
    await setLocale('en');
    const html = render(
      <AlertBanner
        alerts={[
          {
            ...(ALERTS[0] as AlertItem),
            severity: 'severe',
            area: 'East Godavari',
            instruction: 'Stay away from the river bank',
          },
        ]}
      />,
    );
    expect(html).toContain(t('alerts.sev.severe'));
    expect(html).toContain(t('alerts.area', { area: 'East Godavari' }));
    expect(html).toContain('Stay away from the river bank');
    expect(html).toContain('href="https://sachet.ndma.gov.in/cap/a1.xml"');
  });
});

describe('AlertsEmpty', () => {
  it.each(LOCALES)('never says there is no alert while the feed is off, in %s', async (code) => {
    await setLocale(code);
    const off = render(<AlertsEmpty checked={false} />);
    expect(off).toContain(t('conditions.noneVerified'));
    expect(off).not.toContain(t('alerts.noneRecent'));
    const read = render(<AlertsEmpty checked />);
    expect(read).toContain(t('alerts.noneRecent'));
    expect(accessibilityIssues(read)).toEqual([]);
  });
});
