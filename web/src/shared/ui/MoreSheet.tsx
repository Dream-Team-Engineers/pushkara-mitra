import { signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { current, hrefFor, type RouteId } from '../../app/router';
import { FLAGS } from '../flags/flags';
import { t, type MessageKey } from '../i18n/i18n';
import { Icon, type IconName } from './Icon';

/**
 * More options (owner request 2026-11-29): the fifth tab opens a bottom sheet of icon tiles for
 * About and contact, Partner, Advertise, Share App, Volunteers and Privacy. Sign-in stays on the
 * header avatar. Escape, the scrim and the close button dismiss it, and it closes on navigation.
 */
/** WhatsApp's public share link: opens WhatsApp with the message filled in; the app sends nothing. */
const WHATSAPP_SHARE = 'https://wa.me/';

export const moreSheetOpen = signal(false);

interface Tile {
  readonly route: RouteId;
  readonly icon: IconName;
  readonly label: MessageKey;
  readonly tone: 'saffron' | 'green' | 'plain';
  readonly show: boolean;
}

function tiles(): readonly Tile[] {
  return [
    { route: 'about', icon: 'book', label: 'more.about', tone: 'saffron', show: true },
    { route: 'advertise', icon: 'megaphone', label: 'more.advertise', tone: 'saffron', show: true },
    { route: 'partner', icon: 'group', label: 'more.partner', tone: 'plain', show: FLAGS.partners },
    {
      route: 'partners',
      icon: 'partners',
      label: 'more.volunteers',
      tone: 'plain',
      show: FLAGS.partners,
    },
    { route: 'privacy', icon: 'shield', label: 'more.privacy', tone: 'plain', show: true },
  ];
}

/** The same icon tile as the menu rows elsewhere in the app, so sizes and colours stay uniform. */
function tileClass(tone: Tile['tone']): string {
  return tone === 'plain' ? 'b-tile' : `b-tile b-tile--${tone}`;
}

/** Opens the phone's share sheet; without one, WhatsApp with the message filled in. No tracking. */
export function shareApp(): void {
  const url = window.location.origin;
  const text = t('more.shareText', { url });
  if (typeof navigator.share === 'function') {
    navigator.share({ text }).catch(() => {
      // Cancelled by the person: nothing to do.
    });
    return;
  }
  window.open(
    `${WHATSAPP_SHARE}?text=${encodeURIComponent(text)}`,
    '_blank',
    'noopener,noreferrer',
  );
}

function close(): void {
  moreSheetOpen.value = false;
  document.getElementById('more-button')?.focus();
}

export function MoreSheet() {
  const sheet = useRef<HTMLDivElement>(null);
  const open = moreSheetOpen.value;
  const route = current.value;

  useEffect(() => {
    moreSheetOpen.value = false;
  }, [route]);

  useEffect(() => {
    if (!open) return undefined;
    const root = sheet.current;
    const focusable = (): HTMLElement[] =>
      root === null ? [] : Array.from(root.querySelectorAll<HTMLElement>('a, button'));
    focusable()[0]?.focus();
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        close();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusable();
      const first = items[0];
      const last = items[items.length - 1];
      if (first === undefined || last === undefined) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!open) return null;
  return (
    <div class="sheet-layer">
      <div class="sheet-layer__scrim" onClick={close} aria-hidden="true" />
      <div class="sheet" ref={sheet} role="dialog" aria-modal="true" aria-labelledby="more-title">
        <span class="sheet__grab" aria-hidden="true" />
        <div class="sheet__head">
          <h2 id="more-title">{t('more.title')}</h2>
          <button type="button" class="sheet__close" aria-label={t('more.close')} onClick={close}>
            <Icon name="close" size={22} />
          </button>
        </div>
        <ul class="more-grid">
          {tiles()
            .filter((tile) => tile.show)
            .map((tile) => (
              <li key={tile.route}>
                <a class="more-tile" href={hrefFor(tile.route)}>
                  <span class={tileClass(tile.tone)}>
                    <Icon name={tile.icon} size={16} />
                  </span>
                  <span>{t(tile.label)}</span>
                </a>
              </li>
            ))}
          <li>
            <button type="button" class="more-tile" onClick={shareApp}>
              <span class={tileClass('green')}>
                <Icon name="whatsapp" size={16} />
              </span>
              <span>{t('more.share')}</span>
            </button>
          </li>
        </ul>
      </div>
    </div>
  );
}
