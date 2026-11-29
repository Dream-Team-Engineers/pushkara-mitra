import { t } from '../../shared/i18n/i18n';
import { Icon, type IconName } from '../../shared/ui/Icon';
import { ScreenHeader } from '../../shared/ui/Layout';
import { CONTACT_EMAIL } from '../contact/ContactUs';

/**
 * Advertise with us (owner request 2026-11-29, email first). Two placements are described: the
 * sponsored strip on Home and a slim banner at the top of pages (never SOS or Help). No price is
 * shown: rates are a business decision still to be made (OQ-044). The enquiry is an email the
 * person sends themselves; nothing is collected in the app.
 */
const PLACEMENTS: readonly {
  readonly icon: IconName;
  readonly title: Parameters<typeof t>[0];
  readonly note: Parameters<typeof t>[0];
}[] = [
  { icon: 'megaphone', title: 'advertise.strip.title', note: 'advertise.strip.note' },
  { icon: 'news', title: 'advertise.banner.title', note: 'advertise.banner.note' },
];

export default function AdvertiseScreen() {
  const href = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
    t('advertise.subject'),
  )}&body=${encodeURIComponent(t('advertise.body'))}`;
  return (
    <>
      <ScreenHeader titleKey="module.advertise.title" subtitleKey="module.advertise.subtitle" />
      <p class="note">{t('advertise.intro')}</p>
      {PLACEMENTS.map((place) => (
        <section key={place.title} class="b-card">
          <div class="b-card__head">
            <span class="b-tile b-tile--saffron">
              <Icon name={place.icon} size={20} />
            </span>
            <h2 class="b-card__title">{t(place.title)}</h2>
          </div>
          <p class="note">{t(place.note)}</p>
        </section>
      ))}
      <p class="note">{t('advertise.rules')}</p>
      <div class="actions">
        <a class="button b-button-wide" href={href}>
          <Icon name="mail" size={18} />
          {t('advertise.cta')}
        </a>
      </div>
      <p class="note">{t('contact.noMail', { email: CONTACT_EMAIL })}</p>
    </>
  );
}
