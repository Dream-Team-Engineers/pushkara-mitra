import { useEffect } from 'preact/hooks';
import { online } from '../shared/data/time';
import { t } from '../shared/i18n/i18n';
import { InstallBanner } from '../shared/pwa/InstallBanner';
import { UpdateBanner } from '../shared/pwa/UpdateBanner';
import { BottomBar } from '../shared/ui/Layout';
import { LanguageSheet } from '../shared/ui/LanguageSheet';
import { RouteView } from './RouteView';
import { current, titleKeyFor } from './router';

export function App() {
  const state = current.value;
  const title = state === 'home' ? t('app.name') : `${t(titleKeyFor(state))} · ${t('app.name')}`;

  useEffect(() => {
    document.title = title;
  }, [title]);

  return (
    <div class="app" data-route={state}>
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
      <UpdateBanner />
      {state === 'profile' ? <InstallBanner /> : null}
      <main id="main" tabIndex={-1}>
        <RouteView />
      </main>
      {state === 'language' || state === 'onboarding' ? null : <BottomBar />}
      <LanguageSheet />
    </div>
  );
}
