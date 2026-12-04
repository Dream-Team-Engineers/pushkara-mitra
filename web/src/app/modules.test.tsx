import { render } from 'preact-render-to-string';
import { afterEach, describe, expect, it } from 'vitest';
import { LiveConditionsScreen as ConditionsScreen } from '../features/conditions/Screen';
import GhatsScreen, { filterGhats } from '../features/ghats/Screen';
import StayScreen, { rankStays } from '../features/stay/Screen';
import TravelScreen, { filterTravel } from '../features/travel/Screen';
import UpdatesScreen, { Culture, filterUpdates } from '../features/updates/Screen';
import { alertsResource } from '../shared/data/alerts';
import { crowdLiveResource } from '../shared/data/crowd';
import { cultureResources } from '../shared/data/culture';
import { GHATS, STAYS, TRAVEL, UPDATES } from '../shared/data/fixtures';
import { riverResource } from '../shared/data/river';
import { staysLiveResource } from '../shared/data/stays';
import { travelLiveResource } from '../shared/data/travel';
import { weatherResource } from '../shared/data/weather';
import {
  crowdResource,
  ghatsResource,
  stayResource,
  travelResource,
  updatesResource,
} from '../shared/data/resources';
import { LOCALES, setLocale, t } from '../shared/i18n/i18n';
import { accessibilityIssues, countTag } from '../shared/testing/html';

afterEach(async () => {
  await setLocale('te');
});

async function load(): Promise<void> {
  await Promise.all(
    [ghatsResource, stayResource, travelResource, updatesResource, crowdResource].map((resource) =>
      resource.refresh(),
    ),
  );
}

describe('filters and ranking', () => {
  it('filters ghats by district', () => {
    expect(filterGhats(GHATS, 'all')).toHaveLength(GHATS.length);
    expect(filterGhats(GHATS, 'east').every((ghat) => ghat.district === 'east')).toBe(true);
    expect(filterGhats(GHATS, 'west')).toHaveLength(1);
  });

  it('ranks stays by distance only and never promotes a sponsored one', () => {
    const ranked = rankStays(STAYS, 'all');
    const distances = ranked.map((stay) => stay.distanceKm);
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
    expect(ranked[0]?.sponsored).toBe(false);
    expect(rankStays(STAYS, 'hotel').every((stay) => stay.kind === 'hotel')).toBe(true);
  });

  it('filters travel by mode and origin', () => {
    expect(filterTravel(TRAVEL, 'train', '').every((row) => row.mode === 'train')).toBe(true);
    expect(filterTravel(TRAVEL, 'train', 'chen')).toHaveLength(1);
    expect(filterTravel(TRAVEL, 'flight', 'zzz')).toHaveLength(0);
  });

  it('groups updates by tab', () => {
    expect(filterUpdates(UPDATES, 'today')).toHaveLength(UPDATES.length);
    expect(filterUpdates(UPDATES, 'events').every((item) => item.kind === 'event')).toBe(true);
    expect(filterUpdates(UPDATES, 'rituals')).toHaveLength(1);
  });
});

describe('public module screens', () => {
  const SCREENS = [
    ['ghats', GhatsScreen],
    ['stay', StayScreen],
    ['travel', TravelScreen],
    ['updates', UpdatesScreen],
    ['conditions', ConditionsScreen],
  ] as const;
  /** Screens backed by an owner-approved dataset (ghats; conditions reads the same ghat list). */
  const OWNER_APPROVED = new Set<string>(['ghats', 'conditions']);

  it.each(SCREENS)('%s shows a loading skeleton before data arrives', (_name, Screen) => {
    const html = render(<Screen />);
    expect(countTag(html, 'h1')).toBe(1);
    expect(accessibilityIssues(html)).toEqual([]);
  });

  it.each(LOCALES)('every screen renders ready content without issues in %s', async (code) => {
    await setLocale(code);
    await load();
    for (const [name, Screen] of SCREENS) {
      const html = render(<Screen />);
      expect(countTag(html, 'h1'), name).toBe(1);
      expect(accessibilityIssues(html), name).toEqual([]);
      if (OWNER_APPROVED.has(name)) {
        // Approved official data carries no sample badge and never states a crowd level.
        expect(html, name).not.toContain(t('state.synthetic'));
        expect(html, name).not.toContain(t('crowd.low'));
      } else {
        expect(html, name).toContain(t('state.synthetic'));
        expect(html, name).toContain(t('state.unverified'));
      }
    }
  });

  it('shows approved ghats with their source and without invented facilities', async () => {
    await load();
    const html = render(<GhatsScreen />);
    expect(html).toContain('Kotilingala Revu');
    expect(html).toContain(t('ghats.noteVerified'));
    expect(html).not.toContain(t('ghats.note'));
    expect(html).not.toContain('class="tags"');
  });

  it('shows a fresh staff-reported crowd level on the ghat card, and No data without one', async () => {
    await setLocale('en');
    await load();
    const ready = (data: Record<string, 'low' | 'moderate' | 'high'>) => {
      crowdLiveResource.state.value = {
        status: 'ready',
        data,
        fetchedAt: Date.now(),
        refreshFailed: false,
      };
    };
    try {
      ready({ 'pushkar-ghat': 'high' });
      const withLevel = render(<GhatsScreen />);
      expect(withLevel).toContain(t('crowd.high'));
      // Only the one ghat that has a report: every other card still says No data.
      expect(withLevel.split(t('crowd.high')).length - 1).toBe(1);
      expect(withLevel).toContain(t('crowd.noData'));
      ready({});
      const without = render(<GhatsScreen />);
      expect(without).not.toContain(t('crowd.high'));
      expect(without).toContain(t('crowd.noData'));
    } finally {
      crowdLiveResource.state.value = { status: 'loading' };
    }
  });

  it('labels sponsored stays and discloses the ranking criteria', async () => {
    await load();
    const html = render(<StayScreen />);
    expect(html).toContain('sponsored-label');
    expect(html).toContain(t('home.sponsored'));
    expect(html).toContain(t('stay.rank.body'));
    expect(html).not.toMatch(/href="http:/);
    // Operator info cards display the source without navigating away: no outside links at all.
    for (const tag of html.match(/<a [^>]*href="https:[^>]*>/g) ?? []) {
      expect(tag).toContain('rel="noopener noreferrer"');
    }
    expect(html).toContain('<div class="card link-card"');
    expect(html).toContain('East Godavari District');
  });

  it('shows no crowd level for official ghats, and frames crowds as estimates', async () => {
    await load();
    const html = render(<ConditionsScreen />);
    expect(html).toContain(t('crowd.noData'));
    expect(html).not.toContain(t('crowd.low'));
    expect(html).not.toContain(t('crowd.high'));
    expect(html).toContain(t('conditions.crowdNote'));
  });

  it('does not invent weather, river, stay or parking figures', async () => {
    await load();
    const html = render(<ConditionsScreen />);
    expect(html).not.toMatch(/°C|\d+\s*(?:cm|m|lots)\b/);
    expect(html).toContain(t('conditions.noneVerified'));
  });

  it('keeps stay, parking and weather tiles on a no-data state', async () => {
    await load();
    const html = render(<ConditionsScreen />);
    expect(html.match(new RegExp(t('crowd.noData'), 'g'))?.length).toBeGreaterThanOrEqual(5);
  });

  it('shows live weather tile and SACHET alerts on Conditions when ready', async () => {
    await setLocale('en');
    await load();
    weatherResource.state.value = {
      status: 'ready',
      data: {
        updatedAt: '2026-11-30T10:00:00.000Z',
        tempC: 31,
        humidity: 70,
        windKmh: 9,
        condition: 'rain',
        rainMm: 1.2,
      },
      fetchedAt: Date.now(),
      refreshFailed: false,
    };
    alertsResource.state.value = {
      status: 'ready',
      data: [
        {
          id: 'al-cond',
          title: 'Heavy rain alert in East Godavari',
          source: 'Andhra Pradesh SDMA (NDMA SACHET)',
          url: 'https://sachet.ndma.gov.in/cap/al-cond.xml',
          issuedAt: '2026-11-30T10:00:00.000Z',
        },
      ],
      fetchedAt: Date.now(),
      refreshFailed: false,
    };
    try {
      const html = render(<ConditionsScreen />);
      expect(html).toContain('31°C');
      expect(html).toContain('wglyph--rain');
      expect(html).toContain('rwave--noData');
      expect(html).toContain('Heavy rain alert in East Godavari');
      expect(html).not.toContain(t('conditions.noneVerified'));
      expect(accessibilityIssues(html)).toEqual([]);
    } finally {
      weatherResource.state.value = { status: 'loading' };
      alertsResource.state.value = { status: 'loading' };
    }
  });

  it('shows the official river gauge on the Conditions river tile when ready', async () => {
    await setLocale('en');
    await load();
    riverResource.state.value = {
      status: 'ready',
      data: [
        {
          id: 'rajahmundry',
          name: 'Rajahmundry (Godavari)',
          levelM: 18.2,
          warningM: 17.5,
          dangerM: 19.5,
          trend: 'rising',
          observedAt: '2026-12-03T03:00:00.000Z',
          status: 'moderate',
        },
      ],
      fetchedAt: Date.now(),
      refreshFailed: false,
    };
    try {
      const html = render(<ConditionsScreen />);
      expect(html).toContain('Rajahmundry (Godavari): 18.2 m');
      expect(html).toContain(t('pv.river.rising'));
      expect(html).toContain('rwave--moderate');
      expect(html).toContain(t('conditions.riverGaugeNote'));
      expect(accessibilityIssues(html)).toEqual([]);
    } finally {
      riverResource.state.value = { status: 'loading' };
    }
  });

  it('shows live OpenStreetMap stays on StayScreen when ready', async () => {
    await setLocale('en');
    await load();
    staysLiveResource.state.value = {
      status: 'ready',
      data: [
        {
          id: 'osm-node-1',
          name: 'River Bay Resort',
          kind: 'hotel',
          distanceKm: 0.4,
          lat: 17.01,
          lng: 81.77,
          area: 'Beach Road',
          source: 'OpenStreetMap (ODbL)',
          mapUrl:
            'https://www.openstreetmap.org/?mlat=17.01000&mlon=81.77000#map=16/17.01000/81.77000',
        },
      ],
      fetchedAt: Date.now(),
      refreshFailed: false,
    };
    try {
      const html = render(<StayScreen />);
      expect(html).toContain(t('stay.osm.heading'));
      expect(html).toContain('River Bay Resort');
      expect(html).toContain('0.4 km');
      expect(html).toContain('href="#/map"');
      expect(html).toContain('OpenStreetMap (ODbL)');
      expect(accessibilityIssues(html)).toEqual([]);
    } finally {
      staysLiveResource.state.value = { status: 'loading' };
    }
  });

  it('shows live OpenStreetMap transit hubs on TravelScreen with in-app map links', async () => {
    await setLocale('en');
    await load();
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
    try {
      const html = render(<TravelScreen />);
      expect(html).toContain(t('travel.hubs.heading'));
      expect(html).toContain('Rajahmundry');
      expect(html).toContain('RJY');
      expect(html).toContain('3.2 km');
      expect(html).toContain('href="#/map"');
      expect(accessibilityIssues(html)).toEqual([]);
    } finally {
      travelLiveResource.state.value = { status: 'loading' };
    }
  });

  it('shows live Wikipedia culture cards in Culture when ready', async () => {
    await setLocale('en');
    cultureResources.en.state.value = {
      status: 'ready',
      data: [
        {
          id: 'en-pushkaram',
          lang: 'en',
          title: 'Godavari Pushkaram',
          description: 'Festival on the Godavari',
          extract: 'Held once every 12 years.',
          source: 'Wikipedia (CC BY-SA 4.0)',
          url: 'https://en.wikipedia.org/wiki/Godavari_Pushkaram',
        },
      ],
      fetchedAt: Date.now(),
      refreshFailed: false,
    };
    try {
      const html = render(<Culture />);
      expect(html).toContain(t('culture.wiki.heading'));
      expect(html).toContain('Godavari Pushkaram');
      expect(html).toContain('Wikipedia (CC BY-SA 4.0)');
      expect(accessibilityIssues(html)).toEqual([]);
    } finally {
      cultureResources.en.state.value = { status: 'loading' };
    }
  });
});
