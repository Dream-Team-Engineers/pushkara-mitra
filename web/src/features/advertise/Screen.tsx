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

/** Planning estimates supplied by the owner (2026-12-14); shown with a "not a guarantee" note (OQ-050). */
const AUDIENCE: readonly {
  readonly value: Parameters<typeof t>[0];
  readonly label: Parameters<typeof t>[0];
}[] = [
  { value: 'advertise.audience.pilgrims.value', label: 'advertise.audience.pilgrims.label' },
  { value: 'advertise.audience.users.value', label: 'advertise.audience.users.label' },
  { value: 'advertise.audience.duration.value', label: 'advertise.audience.duration.label' },
];

/** A static, plainly labelled layout sample: no real advertiser, no link, nothing scrolls. */
function Sample({ kind }: { readonly kind: 'strip' | 'banner' }) {
  return (
    <div class={`ad-sample ad-sample--${kind}`} role="img" aria-label={t('advertise.sample.tag')}>
      <span class="ad-sample__badge">{t('advertise.sample.sponsored')}</span>
      <span class="ad-sample__text">{t(`advertise.sample.${kind}`)}</span>
      <span class="ad-sample__tag">{t('advertise.sample.tag')}</span>
    </div>
  );
}

export default function AdvertiseScreen() {
  const href = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
    t('advertise.subject'),
  )}&body=${encodeURIComponent(t('advertise.body'))}`;
  return (
    <>
      <ScreenHeader titleKey="module.advertise.title" subtitleKey="module.advertise.subtitle" />
      <p class="note">{t('advertise.intro')}</p>
      <section class="ad-audience" aria-labelledby="ad-audience-title">
        <h2 id="ad-audience-title" class="ad-audience__strip">
          {t('advertise.audience.title')}
        </h2>
        <ul class="ad-audience__cards">
          {AUDIENCE.map((item) => (
            <li key={item.label} class="ad-audience__card">
              <b>{t(item.value)}</b>
              <span>{t(item.label)}</span>
            </li>
          ))}
        </ul>
        <p class="note ad-audience__note">{t('advertise.audience.note')}</p>
      </section>
      {PLACEMENTS.map((place, index) => (
        <section key={place.title} class="b-card">
          <div class="b-card__head">
            <span class="b-tile b-tile--saffron">
              <Icon name={place.icon} size={20} />
            </span>
            <h2 class="b-card__title">{t(place.title)}</h2>
          </div>
          <p class="note">{t(place.note)}</p>
          <Sample kind={index === 0 ? 'strip' : 'banner'} />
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
