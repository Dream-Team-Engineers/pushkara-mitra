import { render } from 'preact-render-to-string';
import { afterEach, describe, expect, it } from 'vitest';
import {
  GHAT_SHUTTLES,
  GUIDE_MODES,
  GUIDE_ROWS,
  SHUTTLE_FIELDS,
} from '../../shared/data/travelGuide';
import { travelLiveResource } from '../../shared/data/travel';
import { LOCALES, setLocale, t } from '../../shared/i18n/i18n';
import { accessibilityIssues } from '../../shared/testing/html';
import TravelGuide from './TravelGuide';

afterEach(async () => {
  travelLiveResource.state.value = { status: 'loading' };
  await setLocale('te');
});

describe('Travel guide', () => {
  it('has rows for every way to arrive; each is sourced or marked as awaiting', () => {
    for (const mode of GUIDE_MODES) {
      expect(
        GUIDE_ROWS.some((row) => row.mode === mode),
        mode,
      ).toBe(true);
    }
    for (const row of GUIDE_ROWS) {
      expect(row.retrieved).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(row.sources.length > 0 || row.awaiting, row.id).toBe(true);
      for (const source of row.sources) expect(source.url.startsWith('https://')).toBe(true);
    }
  });

  it('lists the five ghats and invents no shuttle detail', () => {
    expect(GHAT_SHUTTLES.map((ghat) => ghat.id)).toEqual([
      'pushkar-ghat',
      'kotilingala-revu',
      'gowthami-ghat',
      'saraswati-ghat',
      'tummalapalli-vari-revu',
    ]);
    // Fill a field only from an official source and update this expectation in the same change.
    for (const ghat of GHAT_SHUTTLES) {
      for (const field of SHUTTLE_FIELDS) expect(ghat.details[field], ghat.id).toBeNull();
    }
  });

  it('shows no fares or timetables and says awaiting for every shuttle field', async () => {
    await setLocale('en');
    const html = render(<TravelGuide />);
    expect(html).not.toContain('₹');
    expect(html).not.toMatch(/Departs|Arrives/);
    const awaiting = html.split(t('travel.guide.awaiting')).length - 1;
    expect(awaiting).toBeGreaterThanOrEqual(GHAT_SHUTTLES.length * (SHUTTLE_FIELDS.length + 1));
  });

  it.each(LOCALES)(
    'renders the accordions, shuttle cards and advisory in %s without a11y issues',
    async (code) => {
      await setLocale(code);
      const html = render(<TravelGuide />);
      expect(html).toContain(t('travel.tourism.title'));
      expect(html).toContain('google.com/maps/dir/');
      expect(html).toContain(t('travel.shuttle.title'));
      expect(html).toContain(t('travel.advisory.text'));
      expect(html).toContain(t('travel.advisory.note'));
      expect(html).toContain('eastgodavari.ap.gov.in');
      expect(html.match(/<details/g)?.length).toBe(4 + GHAT_SHUTTLES.length);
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
    expect(html).toContain('3.2 km');
    expect(html).toContain('href="#/map"');
  });

  it('links the train, bus and flight accordions to the travel places on the map', async () => {
    await setLocale('en');
    const html = render(<TravelGuide />);
    expect(html.split('href="#/map?show=transport"').length - 1).toBe(3);
    expect(html).toContain(t('travel.transportOnMap'));
  });
});
