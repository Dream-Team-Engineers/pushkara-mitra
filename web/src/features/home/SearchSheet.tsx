import { useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { hrefFor, type RouteId } from '../../app/router';
import type { GhatFixture } from '../../shared/data/fixtures';
import { ghatsResource } from '../../shared/data/resources';
import { useResource } from '../../shared/data/useResource';
import { t, type MessageKey } from '../../shared/i18n/i18n';
import { UPDATES_TAB } from '../../shared/flags/flags';
import { Icon } from '../../shared/ui/Icon';

const ALL_PAGES: readonly { id: RouteId; label: MessageKey }[] = [
  { id: 'ghats', label: 'module.ghats.title' },
  { id: 'group', label: 'module.group.title' },
  { id: 'map', label: 'module.map.title' },
  { id: 'travel', label: 'module.travel.title' },
  { id: 'stay', label: 'module.stay.title' },
  { id: 'help', label: 'module.help.title' },
  { id: 'updates', label: 'module.updates.title' },
  { id: 'conditions', label: 'module.conditions.title' },
  { id: 'partner', label: 'module.partner.title' },
  { id: 'partners', label: 'module.partners.title' },
  { id: 'settings', label: 'settings.title' },
  { id: 'about', label: 'more.about' },
];

const PAGES = UPDATES_TAB ? ALL_PAGES : ALL_PAGES.filter((page) => page.id !== 'updates');

function ghatNames(ghat: GhatFixture): string {
  return [ghat.name, ghat.nameTe, ghat.nameHi, ghat.town].filter(Boolean).join(' ');
}

/** Search over the app's pages and the ghat list. Nothing typed here leaves the device. */
export function SearchSheet({ onClose }: { readonly onClose: () => void }) {
  const query = useSignal('');
  const input = useRef<HTMLInputElement>(null);
  const ghats = useResource(ghatsResource);

  useEffect(() => {
    input.current?.focus();
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const needle = query.value.trim().toLowerCase();
  const matches = (text: string): boolean => text.toLowerCase().includes(needle);
  const pages = PAGES.filter((page) => matches(t(page.label)));
  const found =
    needle === '' || ghats.status !== 'ready'
      ? []
      : ghats.data.filter((ghat) => matches(ghatNames(ghat))).slice(0, 8);

  return (
    <div class="sheet-layer">
      <div class="sheet-layer__scrim" onClick={onClose} aria-hidden="true" />
      <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="search-title">
        <span class="sheet__grab" aria-hidden="true" />
        <div class="sheet__head">
          <h2 id="search-title">{t('fg.home.search')}</h2>
          <button type="button" class="sheet__close" aria-label={t('more.close')} onClick={onClose}>
            <Icon name="close" size={22} />
          </button>
        </div>
        <input
          ref={input}
          type="search"
          class="fg-search"
          value={query.value}
          aria-label={t('fg.home.searchHint')}
          placeholder={t('fg.home.searchHint')}
          onInput={(event) => {
            query.value = event.currentTarget.value;
          }}
        />
        <ul class="fg-search__results">
          {found.map((ghat) => (
            <li key={ghat.id}>
              <a href={hrefFor('ghats')} onClick={onClose}>
                <Icon name="temple" size={18} />
                {ghat.name}
              </a>
            </li>
          ))}
          {pages.map((page) => (
            <li key={page.id}>
              <a href={hrefFor(page.id)} onClick={onClose}>
                <Icon name="back" size={16} />
                {t(page.label)}
              </a>
            </li>
          ))}
        </ul>
        {found.length + pages.length === 0 ? <p class="note">{t('fg.home.noResults')}</p> : null}
      </div>
    </div>
  );
}
