import { hrefFor, type RouteId } from '../../app/router';
import { locale, LOCALE_NAMES, t, type MessageKey } from '../../shared/i18n/i18n';
import { Icon, type IconName } from '../../shared/ui/Icon';
import { languageSheetOpen } from '../../shared/ui/LanguageSheet';
import { TopBar } from '../../shared/ui/Layout';
import { shareApp } from '../../shared/ui/shareApp';
import { TILES, visibleTiles, type HomeTile } from '../home/Screen';

const ART = '/design/home';

/** Screens that left the bottom bar (M8) or had no tile, drawn like the Home tiles. */
export const MORE_TILES: readonly HomeTile[] = [
  { id: 'map', art: 'pin', label: 'module.map.title' },
  { id: 'weather', art: 'weather', label: 'weather.page.title' },
];

interface MenuRow {
  readonly id: RouteId;
  readonly icon: IconName;
  readonly label: MessageKey;
}

const ROWS: readonly MenuRow[] = [
  { id: 'alerts', icon: 'bell', label: 'alerts.title' },
  { id: 'settings', icon: 'edit', label: 'settings.title' },
  { id: 'about', icon: 'info', label: 'fg.profile.about' },
  { id: 'privacy', icon: 'shield', label: 'more.privacy' },
  { id: 'credits', icon: 'book', label: 'credits.title' },
];

/**
 * The Menu tab (M8): every screen in one place, Quick Access first, then the rest. Home keeps its
 * Quick Access tiles too. Nothing here reads or stores location.
 */
export default function MenuScreen() {
  return (
    <div class="fg-menu-screen">
      <TopBar title={t('nav.menu')} language={false} />
      <h2 class="section__title">{t('home.quickAccess')}</h2>
      <ul class="fg-tiles">
        {visibleTiles([...TILES, ...MORE_TILES]).map((tile) => (
          <li key={tile.id}>
            <a class="fg-card" href={hrefFor(tile.id)}>
              <img src={`${ART}/${tile.art}.svg`} width={144} height={144} alt="" />
              {t(tile.label)}
            </a>
          </li>
        ))}
      </ul>
      <h2 class="section__title">{t('nav.more')}</h2>
      <ul class="fg-menu">
        {ROWS.map((row) => (
          <li key={row.id}>
            <a href={hrefFor(row.id)}>
              <span class="fg-menu__icon">
                <Icon name={row.icon} size={23} />
              </span>
              <span class="fg-menu__label">{t(row.label)}</span>
              <Icon name="next" size={14} />
            </a>
          </li>
        ))}
        <li>
          <button
            type="button"
            id="language-button"
            aria-haspopup="dialog"
            aria-expanded={languageSheetOpen.value}
            onClick={() => {
              languageSheetOpen.value = true;
            }}
          >
            <span class="fg-menu__icon">
              <Icon name="globe" size={23} />
            </span>
            <span class="fg-menu__label">{t('fg.profile.language')}</span>
            <span class="fg-menu__value">{LOCALE_NAMES[locale.value]}</span>
            <Icon name="chevron" size={14} />
          </button>
        </li>
        <li>
          <button type="button" onClick={shareApp}>
            <span class="fg-menu__icon">
              <Icon name="whatsapp" size={23} />
            </span>
            <span class="fg-menu__label">{t('more.share')}</span>
            <Icon name="next" size={14} />
          </button>
        </li>
      </ul>
    </div>
  );
}
