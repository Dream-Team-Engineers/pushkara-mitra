import { useSignal } from '@preact/signals';
import { hrefFor } from '../../app/router';
import { t } from '../../shared/i18n/i18n';
import {
  NOTICE_KINDS,
  sendNotice,
  type NoticeKind,
  type SendOutcome,
} from '../../shared/group/noticeClient';
import { useGhatNames } from '../../shared/group/notices';

/**
 * Pick one of the five ready-made messages (ADR 0023). A ghat is chosen by hand from the list, never
 * from the phone's position.
 */
export function SendMessage({
  groupId,
  onSent,
}: {
  readonly groupId: string;
  readonly onSent: () => void;
}) {
  const kind = useSignal<NoticeKind | null>(null);
  const ghat = useSignal('');
  const busy = useSignal(false);
  const outcome = useSignal<SendOutcome | null>(null);
  const ghats = useGhatNames();
  const chosen = kind.value;
  const needsGhat = chosen === 'meet' || chosen === 'lost';

  const submit = async (): Promise<void> => {
    if (chosen === null) return;
    busy.value = true;
    const result = await sendNotice(groupId, chosen, needsGhat && ghat.value ? ghat.value : null);
    outcome.value = result;
    busy.value = false;
    if (result !== 'sent') return;
    kind.value = null;
    ghat.value = '';
    onSent();
  };

  return (
    <section class="gm-send" aria-labelledby="gm-send-title">
      <h2 id="gm-send-title">{t('group.msg.title')}</h2>
      <div class="gm-choices">
        {NOTICE_KINDS.map((option) => (
          <button
            key={option}
            type="button"
            class="gm-choice"
            aria-pressed={chosen === option}
            onClick={() => {
              kind.value = option;
              outcome.value = null;
            }}
          >
            {t(`group.msg.${option}`)}
          </button>
        ))}
      </div>
      {needsGhat ? (
        <label class="group-field" for="gm-ghat">
          <span>{t('group.msg.ghat')}</span>
          <select
            id="gm-ghat"
            value={ghat.value}
            onChange={(event) => {
              ghat.value = event.currentTarget.value;
            }}
          >
            <option value="">
              {t(chosen === 'meet' ? 'group.msg.ghatChoose' : 'group.msg.ghatNone')}
            </option>
            {ghats.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {chosen === 'lost' ? (
        <p class="gm-warn">
          {t('group.msg.lostWarn')} <a href={hrefFor('help')}>112</a>
        </p>
      ) : null}
      <button
        type="button"
        class="fg-button"
        disabled={busy.value || chosen === null || (chosen === 'meet' && ghat.value === '')}
        onClick={() => void submit()}
      >
        {t('group.msg.sendButton')}
      </button>
      {outcome.value === null ? null : (
        <p class="gm-note" role="status">
          {t(
            outcome.value === 'sent'
              ? 'group.msg.sent'
              : outcome.value === 'limit'
                ? 'group.msg.limit'
                : 'group.msg.failed',
          )}
        </p>
      )}
    </section>
  );
}
