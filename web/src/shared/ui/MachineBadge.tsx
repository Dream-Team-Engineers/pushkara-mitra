import { t } from '../i18n/i18n';

/** Small badge shown beside machine-translated text until a native reviewer approves it in the Sheet. */
export function MachineBadge({ isMachine }: { readonly isMachine: boolean }) {
  if (!isMachine) return null;
  return <span class="badge badge--warn">{t('badge.machineTranslated')}</span>;
}
