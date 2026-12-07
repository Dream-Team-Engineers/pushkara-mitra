import { hrefFor } from '../../app/router';
import { t } from '../../shared/i18n/i18n';
import { Icon } from '../../shared/ui/Icon';

/** The one introduction screen of the design. */
export default function OnboardingScreen() {
  return (
    <div class="fg-onb">
      <img
        class="fg-onb__art"
        src="/design/onboarding.webp"
        width={390}
        height={441}
        alt=""
        aria-hidden="true"
      />
      <div class="fg-onb__body">
        <h1 id="screen-title" tabIndex={-1}>
          {t('fg.onb.title')}
        </h1>
        <p>{t('fg.onb.body')}</p>
        <div class="fg-onb__dots" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
        </div>
        <div class="fg-onb__row">
          <a class="fg-onb__skip" href={hrefFor('home')}>
            {t('fg.skip')}
          </a>
          <a class="fg-onb__next" href={hrefFor('home')} aria-label={t('fg.next')}>
            <Icon name="next" size={26} />
          </a>
        </div>
      </div>
    </div>
  );
}
