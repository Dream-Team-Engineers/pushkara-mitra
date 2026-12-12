import { useSignal } from '@preact/signals';
import { sendSos, type SosCategory, type SosResult } from '../../shared/data/sos';
import { t, type MessageKey } from '../../shared/i18n/i18n';
import { Icon } from '../../shared/ui/Icon';

/**
 * "Alert the staff desk" (ADR 0015), shown under the call buttons only when `sosDispatch` is on.
 * Calling 112 stays first and fastest. One tap sends the kind of help needed; the card then says
 * exactly what the server said, never "help is coming". No location is sent (OQ-035).
 */
const CHOICES: readonly { readonly category: SosCategory; readonly label: MessageKey }[] = [
  { category: 'medical', label: 'sos.alert.medical' },
  { category: 'lost', label: 'sos.alert.lost' },
  { category: 'crowd', label: 'sos.alert.crowd' },
  { category: 'other', label: 'sos.alert.other' },
];

type State = { readonly kind: 'idle' } | { readonly kind: 'sending' } | SosResult;

const OUTCOME: Readonly<Record<SosResult['kind'], MessageKey>> = {
  notified: 'sos.alert.notified',
  received: 'sos.alert.received',
  failed: 'sos.alert.failed',
};

export function SosAlert({
  send = sendSos,
}: {
  readonly send?: (category: SosCategory) => Promise<SosResult>;
}) {
  const state = useSignal<State>({ kind: 'idle' });
  const current = state.value;
  const busy = current.kind === 'sending';
  return (
    <section class="fg-card sos-alert" aria-labelledby="sos-alert-title">
      <h2 id="sos-alert-title" class="section__title">
        <Icon name="megaphone" size={22} />
        {t('sos.alert.title')}
      </h2>
      <p class="card__meta">{t('sos.alert.intro')}</p>
      <div class="fg-sos-tiles">
        {CHOICES.map((choice) => (
          <button
            key={choice.category}
            type="button"
            disabled={busy || current.kind === 'notified' || current.kind === 'received'}
            onClick={() => {
              state.value = { kind: 'sending' };
              void send(choice.category).then((result) => {
                state.value = result;
              });
            }}
          >
            <span>{t(choice.label)}</span>
          </button>
        ))}
      </div>
      <p class="sos-alert__state" role="status" aria-live="assertive">
        {current.kind === 'idle'
          ? ''
          : current.kind === 'sending'
            ? t('sos.alert.sending')
            : t(OUTCOME[current.kind])}
        {current.kind === 'notified' || current.kind === 'received' ? (
          <small> {t('sos.alert.reference', { ref: current.reference })}</small>
        ) : null}
      </p>
    </section>
  );
}
