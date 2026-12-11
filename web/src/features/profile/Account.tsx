import { useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { BUILD_ID } from '../../shared/build';
import {
  remembered,
  renderGoogleButton,
  signInError,
  signOut,
  user,
} from '../../shared/auth/google';
import { hrefFor } from '../../app/router';
import { isEnabled } from '../../shared/flags/flags';
import { t } from '../../shared/i18n/i18n';
import { Bi } from '../../shared/ui/Bi';
import { Icon, type IconName } from '../../shared/ui/Icon';
import { PrototypeBanner } from '../../shared/ui/Layout';

/**
 * Account block on My Profile: the one place to sign in, with the Google account on the phone (the one used for the Play
 * Store), so there is no password and no OTP. Sign-in exists only where the build has a Google client ID
 * (staging first, flag `googleSignIn`); elsewhere the screen says it is not switched on (ADR 0008, OQ-030).
 * Adults only: the Google button appears after the age and consent boxes, and the server records the consent. The signed-in person lives in memory only.
 */
/** One menu row (Design B): icon tile, label with an optional second line, chevron. */
function MenuRow({
  href,
  icon,
  label,
  meta,
  tone,
}: {
  readonly href: string;
  readonly icon: IconName;
  readonly label: string;
  readonly meta?: string;
  readonly tone?: 'saffron' | 'danger';
}) {
  return (
    <li>
      <a class={tone === 'danger' ? 'b-row b-row--danger' : 'b-row'} href={href}>
        <span class={tone === undefined ? 'b-tile' : `b-tile b-tile--${tone}`}>
          <Icon name={icon} size={20} />
        </span>
        <span class="b-row__label">
          {label}
          {meta === undefined ? null : <span class="b-row__meta">{meta}</span>}
        </span>
        <span class="b-row__go">
          <Icon name="next" size={18} />
        </span>
      </a>
    </li>
  );
}

/** Partners / Volunteers (when on), privacy, and, once signed in, deleting the account. */
function MeMenu({ signedIn }: { readonly signedIn: boolean }) {
  return (
    <ul class="b-menu b-card" aria-label={t('nav.me')}>
      <MenuRow href={hrefFor('privacy')} icon="shield" label={t('account.privacyLink')} />
      {signedIn ? (
        <MenuRow
          href={hrefFor('deleteAccount')}
          icon="trash"
          label={t('account.deleteLink')}
          tone="danger"
        />
      ) : null}
    </ul>
  );
}

/** The signed-in person on a header-coloured card (Design B), with Sign out. */
function SignedIn() {
  const person = user.value;
  if (person === null) return null;
  return (
    <section class="b-profile" aria-labelledby="account-name">
      <span class="b-profile__avatar" aria-hidden="true">
        {person.name === '' ? (
          <Icon name="person" size={22} />
        ) : (
          person.name.slice(0, 1).toUpperCase()
        )}
      </span>
      <div class="b-profile__text">
        <h2 id="account-name" class="b-profile__name">
          {person.name === '' ? t('account.signedIn') : person.name}
        </h2>
        <p class="b-profile__meta">
          {person.email === ''
            ? t(remembered.value ? 'me.profile.remembered' : 'me.profile.session')
            : person.email}
        </p>
      </div>
      <button
        type="button"
        class="b-profile__action"
        onClick={() => {
          void signOut();
        }}
      >
        {t('account.signout')}
      </button>
    </section>
  );
}

/**
 * The age and consent boxes and the Google button; also used by the launch sign-in screen, which is
 * `compact`: the same boxes and button without the explanations.
 */
export function SignInForm({ compact = false }: { readonly compact?: boolean }) {
  const adult = useSignal(false);
  const consent = useSignal(false);
  const loadFailed = useSignal(false);
  const slot = useRef<HTMLDivElement>(null);
  const live = isEnabled('googleSignIn');
  const ready = adult.value && consent.value;
  const signedIn = user.value !== null;

  useEffect(() => {
    if (!live || !ready || signedIn || slot.current === null) return;
    loadFailed.value = false;
    renderGoogleButton(slot.current).catch(() => {
      loadFailed.value = true;
    });
  }, [live, ready, signedIn, loadFailed]);

  return (
    <>
      {live ? null : <PrototypeBanner />}
      {compact ? null : <p class="note">{t('account.intro')}</p>}
      <div class="field field--check">
        <input
          id="me-adult"
          type="checkbox"
          checked={adult.value}
          onChange={(event) => {
            adult.value = event.currentTarget.checked;
          }}
        />
        <label for="me-adult">{t('account.age.adult')}</label>
      </div>
      {compact ? null : <p class="note">{t('account.adultsOnly')}</p>}
      <div class="field field--check">
        <input
          id="me-consent"
          type="checkbox"
          checked={consent.value}
          onChange={(event) => {
            consent.value = event.currentTarget.checked;
          }}
        />
        <label for="me-consent">{t('account.consent')}</label>
      </div>
      {compact ? null : <p class="note">{t('proto.consentPending')}</p>}
      <div class="actions">
        {live && ready ? (
          <div class="google-slot" ref={slot} />
        ) : (
          <button type="button" class="button google-placeholder" disabled>
            <Icon name="lock" size={16} />
            <Bi k="account.signin" />
          </button>
        )}
      </div>
      {live && !ready && !compact ? <p class="note">{t('account.ready')}</p> : null}
      {live ? null : <p class="note">{t('account.pending')}</p>}
      {signInError.value ? (
        <p class="field__error" role="alert">
          {t('account.error')}
        </p>
      ) : null}
      {loadFailed.value ? (
        <p class="field__error" role="alert">
          {t('account.loadFailed')}
        </p>
      ) : null}
    </>
  );
}

export default function Account() {
  if (user.value !== null) {
    return (
      <>
        <SignedIn />
        <p class="note">
          {remembered.value ? t('account.rememberedNote') : t('account.memoryOnly')}
        </p>
        <MeMenu signedIn />
        <p class="build-id">Build {BUILD_ID}</p>
      </>
    );
  }

  return (
    <>
      <SignInForm />
      <MeMenu signedIn={false} />
      <p class="build-id">Build {BUILD_ID}</p>
    </>
  );
}
