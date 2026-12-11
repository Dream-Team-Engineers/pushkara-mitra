import { BUILD_ID } from '../../shared/build';
import { hrefFor } from '../../app/router';
import { t } from '../../shared/i18n/i18n';
import { Bi } from '../../shared/ui/Bi';
import { Icon } from '../../shared/ui/Icon';
import { ScreenHeader } from '../../shared/ui/Layout';
import { ContactUs } from '../contact/ContactUs';
import { QUICK_CARDS } from '../home/Screen';

/** About us and contact us in one place (owner request 2026-11-29; Contact moved here from Me). */
export default function AboutScreen() {
  return (
    <>
      <ScreenHeader titleKey="module.about.title" />
      <section class="b-card" aria-labelledby="about-intro-title">
        <h2 id="about-intro-title" class="b-card__title">
          <Bi k="app.name" />
        </h2>
        <p class="note">{t('settings.about.intro')}</p>
        <p class="disclaimer">
          <Bi k="app.disclaimer" stacked />
        </p>
        <ul class="b-menu">
          <li>
            <a class="b-row" href={hrefFor('privacy')}>
              <span class="link-card__icon">
                <Icon name="shield" size={20} />
              </span>
              <span class="b-row__label">{t('account.privacyLink')}</span>
              <span class="b-row__go">
                <Icon name="next" size={18} />
              </span>
            </a>
          </li>
          <li>
            <a class="b-row" href={hrefFor('settings')}>
              <span class="link-card__icon">
                <Icon name="book" size={20} />
              </span>
              <span class="b-row__label">{t('settings.about.title')}</span>
              <span class="b-row__go">
                <Icon name="next" size={18} />
              </span>
            </a>
          </li>
          <li>
            <a class="b-row" href={hrefFor('credits')}>
              <span class="link-card__icon">
                <Icon name="book" size={20} />
              </span>
              <span class="b-row__label">{t('about.creditsLink')}</span>
              <span class="b-row__go">
                <Icon name="next" size={18} />
              </span>
            </a>
          </li>
        </ul>
      </section>
      <section class="b-card" aria-labelledby="about-more-title">
        <h2 id="about-more-title" class="b-card__title">
          {t('fg.about.more')}
        </h2>
        <ul class="b-menu">
          {QUICK_CARDS.map((card) => (
            <li key={card.id}>
              <a class="b-row" href={hrefFor(card.id)}>
                <span class="link-card__icon">
                  <Icon name={card.icon} size={20} />
                </span>
                <span class="b-row__label">{t(card.title)}</span>
                <span class="b-row__go">
                  <Icon name="next" size={18} />
                </span>
              </a>
            </li>
          ))}
        </ul>
      </section>
      <ContactUs />
      <p class="build-id">Build {BUILD_ID}</p>
    </>
  );
}
