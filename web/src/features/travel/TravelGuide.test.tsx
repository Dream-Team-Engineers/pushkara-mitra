import { render } from 'preact-render-to-string';
import { afterEach, describe, expect, it } from 'vitest';
import { GUIDE_FACTS, GUIDE_MODES } from '../../shared/data/travelGuide';
import { travelLiveResource } from '../../shared/data/travel';
import { LOCALES, setLocale, t } from '../../shared/i18n/i18n';
import { accessibilityIssues } from '../../shared/testing/html';
import TravelGuide from './TravelGuide';

afterEach(async () => {
  travelLiveResource.state.value = { status: 'loading' };
  await setLocale('te');
});

describe('Travel guide', () => {
  it('has a sourced fact for every way to arrive, each with a source and retrieval date', () => {
    for (const mode of GUIDE_MODES) {
      expect(
        GUIDE_FACTS.some((fact) => fact.mode === mode),
        mode,
      ).toBe(true);
    }
    for (const fact of GUIDE_FACTS) {
      expect(fact.source).not.toBe('');
      expect(fact.sourceUrl.startsWith('https://')).toBe(true);
      expect(fact.retrieved).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('shows no fares or timetables', async () => {
    await setLocale('en');
    const html = render(<TravelGuide />);
    expect(html).not.toContain('₹');
    expect(html).not.toMatch(/Departs|Arrives/);
  });

  it.each(LOCALES)(
    'renders the accordions, facts and sources in %s without a11y issues',
    async (code) => {
      await setLocale(code);
      const html = render(<TravelGuide />);
      expect(html).toContain(t('travel.guide.title'));
      expect(html).toContain(t('travel.guide.air.fact'));
      expect(html).toContain('eastgodavari.ap.gov.in');
      expect(html.match(/<details/g)?.length).toBe(4);
      expect(accessibilityIssues(html), code).toEqual([]);
    },
  );

  it('puts live hubs inside their own mode accordion', async () => {
    await setLocale('en');
    travelLiveResource.state.value = {
      status: 'ready',
      data: [
        {
          id: 'transit-node-1',
          name: 'Rajahmundry',
          mode: 'train',
          code: 'RJY',
          distanceKm: 3.2,
          lat: 16.98404,
          lng: 81.78396,
          source: 'OpenStreetMap (ODbL)',
        },
      ],
      fetchedAt: Date.now(),
      refreshFailed: false,
    };
    const html = render(<TravelGuide />);
    expect(html).toContain('Rajahmundry');
    expect(html).toContain('3.2 km');
    expect(html).toContain('href="#/map"');
  });
});
