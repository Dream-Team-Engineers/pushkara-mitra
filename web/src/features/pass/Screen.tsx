import { useSignal } from '@preact/signals';
import { user } from '../../shared/auth/google';
import { t } from '../../shared/i18n/i18n';
import { Icon, type IconName } from '../../shared/ui/Icon';
import { PrototypeBanner, TopBar } from '../../shared/ui/Layout';

const CARD = '/design/pass-card.webp';

/**
 * Pilgrim Pass, as drawn in the design. Flag `pilgrimPass` is off: no pass is issued, nothing is
 * checked at a ghat, and the picture is a sample. The screen says so under the buttons.
 */
export default function PassScreen() {
  const failed = useSignal(false);
  const name = user.value?.name ?? '';
  const rows: readonly { icon: IconName; text: string }[] = [
    { icon: 'person', text: name === '' ? t('fg.pass.pilgrim') : name },
    { icon: 'group', text: t('fg.pass.adults') },
    { icon: 'calendar', text: t('fg.pass.dates') },
    { icon: 'pin', text: t('fg.pass.ghats') },
  ];
  const download = (): void => {
    const link = document.createElement('a');
    link.href = CARD;
    link.download = 'pushkara-mitra-sample-pass.webp';
    link.click();
  };
  const share = (): void => {
    failed.value = false;
    const data = { title: t('app.name'), url: window.location.origin };
    if (typeof navigator.share !== 'function') {
      failed.value = true;
      return;
    }
    navigator.share(data).catch(() => undefined);
  };
  return (
    <>
      <TopBar title={t('fg.pass.title')} />
      <img class="fg-pass__card" src={CARD} width={326} height={389} alt={t('fg.pass.cardAlt')} />
      <ul class="fg-rows">
        {rows.map((row) => (
          <li key={row.icon}>
            <Icon name={row.icon} size={24} />
            <span>{row.text}</span>
          </li>
        ))}
      </ul>
      <div class="fg-pass__actions">
        <button type="button" class="fg-pass__download" onClick={download}>
          <Icon name="download" size={22} />
          {t('fg.pass.download')}
        </button>
        <button type="button" class="fg-pass__share" onClick={share}>
          <Icon name="share" size={22} />
          {t('fg.pass.share')}
        </button>
      </div>
      <p class="fg-pass__note" role="note">
        {failed.value ? t('fg.soon') : t('fg.pass.sample')}
      </p>
      <img
        class="fg-foot-art"
        src="/design/pass-foot.webp"
        width={390}
        height={108}
        alt=""
        aria-hidden="true"
      />
      <PrototypeBanner />
    </>
  );
}
