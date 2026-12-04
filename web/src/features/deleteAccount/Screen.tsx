import { useSignal } from '@preact/signals';
import { hrefFor } from '../../app/router';
import { deleteAccount, user, type DeleteResult } from '../../shared/auth/google';
import { t } from '../../shared/i18n/i18n';
import { ScreenHeader } from '../../shared/ui/Layout';

/**
 * Delete my account and data (also the public address `#/delete-account` that app stores ask for).
 * The button erases the server records for the signed-in person (DELETE /api/v1/me) and success is
 * shown only when the server confirms it. DRAFT wording, legal review pending (OQ-030).
 */
export default function DeleteAccountScreen() {
  const result = useSignal<DeleteResult | null>(null);
  const busy = useSignal(false);
  return (
    <>
      <ScreenHeader titleKey="delete.title" />
      <p class="notice notice--warn" role="note">
        {t('privacy.status')}
      </p>
      <p class="note">{t('delete.what')}</p>
      <p class="note">{t('delete.how')}</p>
      <p class="note">{t('delete.google')}</p>
      {user.value === null && result.value === null ? (
        <p class="note">{t('delete.notSignedIn')}</p>
      ) : null}
      {result.value === 'done' ? (
        <p class="notice" role="status">
          {t('delete.done')}
        </p>
      ) : null}
      {result.value === 'failed' || result.value === 'signInAgain' ? (
        <p class="field__error" role="alert">
          {t(result.value === 'failed' ? 'delete.failed' : 'delete.signInAgain')}
        </p>
      ) : null}
      {user.value === null ? null : (
        <div class="actions">
          <button
            type="button"
            class="button button--danger"
            disabled={busy.value}
            onClick={() => {
              busy.value = true;
              result.value = null;
              void deleteAccount().then((outcome) => {
                result.value = outcome;
                busy.value = false;
              });
            }}
          >
            {t('delete.button')}
          </button>
        </div>
      )}
      <p class="note">{t('delete.contact')}</p>
      <p class="note">
        <a href={hrefFor('privacy')}>{t('account.privacyLink')}</a>
      </p>
    </>
  );
}
