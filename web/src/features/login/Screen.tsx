import { useEffect } from 'preact/hooks';
import { hrefFor } from '../../app/router';
import { user } from '../../shared/auth/google';
import { t } from '../../shared/i18n/i18n';
import { SignInForm } from '../profile/Account';

/**
 * Sign in at launch, after the language choice and the introduction (Lead decision 2026-12-11).
 * Signing in is optional: "Continue as guest" opens the app, and ghats and emergency numbers never
 * need an account. It uses the same age and consent boxes as My Profile. Nothing records the guest
 * choice, and a person whose session is still open goes straight on.
 */
export default function LoginScreen() {
  const signedIn = user.value !== null;
  useEffect(() => {
    if (signedIn) window.location.replace(hrefFor('home'));
  }, [signedIn]);

  return (
    <div class="fg-lang fg-login">
      <img
        class="fg-lang__logo"
        src="/design/logo.webp"
        width={190}
        height={148}
        alt=""
        aria-hidden="true"
      />
      <h1 id="screen-title" tabIndex={-1}>
        {t('login.title')}
      </h1>
      <div class="fg-login__form">
        <SignInForm compact />
      </div>
      <a class="fg-login__guest" href={hrefFor('home')}>
        {t('login.guest')} →
      </a>
      <a class="fg-login__privacy" href={hrefFor('privacy')}>
        {t('more.privacy')}
      </a>
    </div>
  );
}
