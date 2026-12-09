import { t } from '../i18n/i18n';

/** WhatsApp's public share link: opens WhatsApp with the message filled in; the app sends nothing. */
const WHATSAPP_SHARE = 'https://wa.me/';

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
