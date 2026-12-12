import { render } from 'preact-render-to-string';
import { afterEach, describe, expect, it } from 'vitest';
import AboutScreen from '../features/about/Screen';
import HomeScreen, { QUICK_CARDS } from '../features/home/Screen';
import ProfileScreen from '../features/profile/Screen';
import SettingsScreen from '../features/settings/Screen';
import ComingSoonScreen from '../features/status/ComingSoonScreen';
import NotFoundScreen from '../features/status/NotFoundScreen';
import { alertsResource } from '../shared/data/alerts';
import { LOCALES, setLocale, t } from '../shared/i18n/i18n';
import { accessibilityIssues, countTag } from '../shared/testing/html';
import { App } from './App';
import { current, hrefFor, ROUTE_IDS } from './router';
import { screenLoader } from './routes';

afterEach(async () => {
  current.value = 'home';
  await setLocale('te');
});

describe('Home screen', () => {
  it.each(LOCALES)(
    'renders one h1, no accessibility issues and the disclaimer in %s',
    async (code) => {
      await setLocale(code);
      const html = render(<HomeScreen />);
      expect(countTag(html, 'h1')).toBe(1);
      expect(accessibilityIssues(html)).toEqual([]);
      expect(html).toContain(t('app.disclaimer'));
    },
  );

  it('orders greeting, banner, countdown, tiles and updates as in the design', () => {
    const html = render(<HomeScreen />);
    const positions = ['fg-home__head', 'fg-home__banner', 'fg-count', 'fg-tiles', 'fg-update'].map(
      (marker) => html.indexOf(marker),
    );
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it("links to the design's tiles, including Emergency", () => {
    const html = render(<HomeScreen />);
    for (const id of ['ghats', 'group', 'travel', 'stay', 'help'] as const) {
      expect(html).toContain(`href="${hrefFor(id)}"`);
    }
  });

  it('keeps every other module reachable from About', () => {
    const html = render(<AboutScreen />);
    expect(QUICK_CARDS).toHaveLength(9);
    for (const card of QUICK_CARDS) expect(html).toContain(`href="${hrefFor(card.id)}"`);
  });

  it('keeps the earlier features: news first, then the drawing, weather, every module', () => {
    const html = render(<HomeScreen />);
    expect(html).not.toContain('id="appearance-button"');
    expect(html).not.toContain('id="language-button"');
    expect(html.indexOf('marquee--news')).toBeLessThan(html.indexOf('fg-home__head'));
    expect(html).toContain(t('fg.home.noWeather'));
    expect(html).toContain(t('home.breakingNews'));
    for (const card of QUICK_CARDS.filter((item) => item.id !== 'map')) {
      expect(html).toContain(`href="${hrefFor(card.id)}"`);
    }
  });

  it('lists the former More items directly on Profile', () => {
    const html = render(<ProfileScreen />);
    expect(html).not.toContain('id="more-button"');
    expect(html).toContain(`href="${hrefFor('advertise')}"`);
    expect(html).toContain(`href="${hrefFor('privacy')}"`);
    expect(html).toContain(t('more.share'));
  });

  it('drops the "not confirmed" note once the owner confirmed the dates (OQ-004)', () => {
    expect(render(<HomeScreen />)).not.toContain(t('home.countdown.pending'));
  });

  it('shows a SACHET alert accessibly when there is one', async () => {
    await setLocale('en');
    alertsResource.state.value = {
      status: 'ready',
      data: [
        {
          id: 'al-1',
          title: 'Thunderstorm warning for East Godavari',
          source: 'Andhra Pradesh SDMA (NDMA SACHET)',
          url: 'https://sachet.ndma.gov.in/cap/al-1.xml',
          issuedAt: '2026-11-30T10:00:00.000Z',
        },
      ],
      fetchedAt: Date.now(),
      refreshFailed: false,
    };
    try {
      const html = render(<HomeScreen />);
      expect(html).toContain('Thunderstorm warning for East Godavari');
      expect(accessibilityIssues(html)).toEqual([]);
    } finally {
      alertsResource.state.value = { status: 'loading' };
    }
  });
});

describe('Settings screen', () => {
  it.each(LOCALES)('renders accessibly in %s with one selected option per group', async (code) => {
    await setLocale(code);
    const html = render(<SettingsScreen />);
    expect(countTag(html, 'h1')).toBe(1);
    expect(accessibilityIssues(html)).toEqual([]);
    expect(html.match(/aria-pressed="true"/g)?.length).toBe(2);
    expect(countTag(html, 'fieldset')).toBe(2);
  });
});

describe('Settings about and licences', () => {
  it.each(LOCALES)('lists fonts and software with licences in %s', async (code) => {
    await setLocale(code);
    const html = render(<SettingsScreen />);
    expect(html).toContain(t('settings.about.title'));
    for (const name of [
      'Inter',
      'Playfair Display',
      'Noto Sans Telugu',
      'Noto Sans Devanagari',
      'Preact',
    ]) {
      expect(html).toContain(name);
    }
    expect(html).toContain('SIL OFL 1.1');
    expect(html).toContain('href="/fonts/Inter-OFL.txt"');
    expect(html).toContain(t('settings.about.reviewPending'));
    expect(accessibilityIssues(html)).toEqual([]);
  });
});

describe('Status screens', () => {
  it('renders the not-found screen with a way home', () => {
    const html = render(<NotFoundScreen />);
    expect(countTag(html, 'h1')).toBe(1);
    expect(html).toContain('href="#/"');
    expect(accessibilityIssues(html)).toEqual([]);
  });

  it('renders the placeholder for a screen that is not built yet', () => {
    current.value = 'ghats';
    const html = render(<ComingSoonScreen />);
    expect(html).toContain(t('module.ghats.title'));
    expect(html).toContain(t('status.comingSoon'));
    expect(accessibilityIssues(html)).toEqual([]);
  });
});

describe('App shell', () => {
  it.each(LOCALES)('has a skip link, main, bottom bar and no issues in %s', async (code) => {
    await setLocale(code);
    const html = render(<App />);
    expect(html).toContain('class="skip-link"');
    expect(countTag(html, 'main')).toBe(1);
    expect(html).toContain(`aria-label="${t('nav.main')}"`);
    expect(html).toContain('aria-current="page"');
    expect(accessibilityIssues(html)).toEqual([]);
  });

  it('shows Home, Group, Menu, SOS and Me in the bottom bar on every screen, Emergency included (M8)', () => {
    const html = render(<App />);
    const bar = html.slice(html.indexOf('<nav class="bottom-bar"'));
    const hrefs = [...bar.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
    expect(hrefs.slice(0, 5)).toEqual(
      (['home', 'group', 'menu', 'help', 'profile'] as const).map((id) => hrefFor(id)),
    );
    expect(bar).toContain('bottom-bar__fab');
    expect(html).not.toContain('fg-sos-fab');
    current.value = 'help';
    expect(render(<App />)).toContain('<nav class="bottom-bar"');
    current.value = 'onboarding';
    expect(render(<App />)).not.toContain('<nav class="bottom-bar"');
  });
});

describe('screen loading', () => {
  it.each(ROUTE_IDS)('resolves a screen component for %s', async (id) => {
    const module = await screenLoader(id)();
    expect(typeof module.default).toBe('function');
  });

  it('resolves the not-found screen', async () => {
    expect(typeof (await screenLoader('notFound')()).default).toBe('function');
  });
});
