import { useEffect } from 'preact/hooks';
import { online } from '../shared/data/time';
import { t } from '../shared/i18n/i18n';
import { InstallBanner } from '../shared/pwa/InstallBanner';
import { UpdateBanner } from '../shared/pwa/UpdateBanner';
import { AdBanner } from '../shared/ui/AdBanner';
import { Icon } from '../shared/ui/Icon';
import { BottomBar } from '../shared/ui/Layout';
import { LanguageSheet } from '../shared/ui/LanguageSheet';
import { MoreSheet } from '../shared/ui/MoreSheet';
import { RouteView } from './RouteView';
import { current, hrefFor, titleKeyFor } from './router';

export function App() {
  const state = current.value;
  const title = state === 'home' ? t('app.name') : `${t(titleKeyFor(state))} · ${t('app.name')}`;

  useEffect(() => {
    document.title = title;
  }, [title]);

  // The first screens draw their own art; Emergency and Pass have no bottom bar in the design.
  const intro = state === 'language' || state === 'onboarding';
  const bar = !intro && state !== 'help' && state !== 'pass';

  return (
    <div class="app" data-route={state} data-bar={bar ? 'yes' : 'no'}>
      <a
        class="skip-link"
        href="#main"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById('main')?.focus();
        }}
      >
        {t('nav.skipToContent')}
      </a>
      {online.value ? null : (
        <p class="offline-banner" role="status">
          {t('state.offline')}
        </p>
      )}
      {intro ? null : <AdBanner />}
      <UpdateBanner />
      {state === 'home' ? <InstallBanner /> : null}
      <main id="main" tabIndex={-1}>
        <RouteView />
      </main>
      {intro ? null : (
        <img class="fg-footer" src="/design/home/footer.svg" alt="" aria-hidden="true" />
      )}
      {intro || state === 'help' || state === 'home' ? null : (
        <a class="fg-sos-fab" href={hrefFor('help')} aria-label={t('nav.sos')}>
          <Icon name="phone" size={18} />
          SOS
        </a>
      )}
      {bar ? <BottomBar /> : null}
      <LanguageSheet />
      <MoreSheet />
    </div>
  );
}
