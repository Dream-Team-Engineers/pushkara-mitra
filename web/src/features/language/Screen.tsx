import { useSignal } from '@preact/signals';
import { hrefFor } from '../../app/router';
import { locale, LOCALE_NAMES, t, type Locale } from '../../shared/i18n/i18n';
import { selectLocale } from '../../shared/i18n/select';
import { Icon } from '../../shared/ui/Icon';

const OPTIONS: readonly { id: Locale; glyph: string; english: string }[] = [
  { id: 'te', glyph: 'తె', english: 'Telugu' },
  { id: 'en', glyph: 'EN', english: 'English' },
  { id: 'hi', glyph: 'हि', english: 'Hindi' },
];

/** Choose Your Language, as drawn in the design. Names stay in their own script. */
export default function LanguageScreen() {
  const failed = useSignal(false);
  return (
    <div class="fg-lang">
      <img
        class="fg-lang__logo"
        src="/design/logo.webp"
        width={190}
        height={148}
        alt=""
        aria-hidden="true"
      />
      <h1 id="screen-title" tabIndex={-1}>
        {t('fg.lang.title')}
      </h1>
      <p>{t('fg.lang.sub')}</p>
      <div class="fg-lang__list">
        {OPTIONS.map((option) => (
          <button
            key={option.id}
            type="button"
            class="fg-lang__option"
            aria-pressed={locale.value === option.id}
            onClick={() => {
              failed.value = false;
              selectLocale(option.id).catch(() => {
                failed.value = true;
              });
            }}
          >
            <span class="fg-lang__glyph" aria-hidden="true">
              {option.glyph}
            </span>
            <span class="fg-lang__name">
              <span lang={option.id}>{LOCALE_NAMES[option.id]}</span>
              <small lang="en">{option.english}</small>
            </span>
            {locale.value === option.id ? (
              <span class="fg-lang__tick">
                <Icon name="check" size={15} />
              </span>
            ) : null}
          </button>
        ))}
      </div>
      {failed.value ? <p role="alert">{t('state.error')}</p> : null}
      <a
        class="fg-button fg-button--amber"
        href={hrefFor('onboarding')}
        onClick={() => {
          // Keeping the shown language also records it, so it is preselected next time.
          selectLocale(locale.value).catch(() => undefined);
        }}
      >
        {t('fg.continue')} →
      </a>
      <img class="fg-lang__skyline" src="/design/home/footer.svg" alt="" aria-hidden="true" />
    </div>
  );
}
