import { render } from 'preact-render-to-string';
import { beforeEach, describe, expect, it } from 'vitest';
import { hrefFor, ROUTE_IDS } from '../../app/router';
import { LOCALES, setLocale, t } from '../../shared/i18n/i18n';
import { TILES, visibleTiles } from '../home/Screen';
import MenuScreen, { MORE_TILES } from './Screen';

describe('Menu screen (M8)', () => {
  beforeEach(async () => {
    await setLocale('en');
  });

  it('holds every Quick Access tile from Home, then Map and Weather', () => {
    const html = render(<MenuScreen />);
    for (const tile of [...TILES, ...MORE_TILES]) {
      expect(html, tile.id).toContain(`href="${hrefFor(tile.id)}"`);
    }
    expect(MORE_TILES.map((tile) => tile.id)).toEqual(['map', 'weather']);
  });

  it('drops the Updates tile when the Updates tab is off', () => {
    expect(visibleTiles(TILES, true).map((tile) => tile.id)).toContain('updates');
    const off = visibleTiles(TILES, false).map((tile) => tile.id);
    expect(off).not.toContain('updates');
    expect(off).toHaveLength(TILES.length - 1);
  });

  it('reaches the screens that left the bottom bar and the settings pages', () => {
    const html = render(<MenuScreen />);
    for (const id of [
      'map',
      'updates',
      'alerts',
      'settings',
      'about',
      'privacy',
      'credits',
    ] as const) {
      expect(html, id).toContain(`href="${hrefFor(id)}"`);
      expect(ROUTE_IDS).toContain(id);
    }
    expect(html).toContain('id="language-button"');
  });

  it.each(LOCALES)('has a title and both section headings in %s', async (code) => {
    await setLocale(code);
    const html = render(<MenuScreen />);
    expect(html).toContain(t('nav.menu'));
    expect(html).toContain(t('home.quickAccess'));
    expect(html).toContain(t('nav.more'));
  });
});
