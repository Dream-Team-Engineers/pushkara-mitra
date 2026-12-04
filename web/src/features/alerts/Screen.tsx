import { useLiveAlerts } from '../../shared/data/alerts';
import { cmsNoticesResource, type CmsNoticeItem } from '../../shared/data/cms';
import { locale, t } from '../../shared/i18n/i18n';
import { AlertBanner } from '../../shared/ui/AlertBanner';
import { Bi } from '../../shared/ui/Bi';
import { Icon } from '../../shared/ui/Icon';
import { MachineBadge } from '../../shared/ui/MachineBadge';
import { ScreenHeader } from '../../shared/ui/Layout';
import { RevealList } from '../../shared/ui/motion/RevealList';
import { useResource } from '../../shared/data/useResource';

/**
 * Safety & Travel Alerts screen (/alerts): shows active NDMA SACHET / AP SDMA warnings and
 * CWC Godavari reference levels without requiring an external link-out, plus staff-verified
 * CMS notices (shuttle buses, advisories) with a "Machine translated" badge where applicable.
 */
const SEVERE: ReadonlySet<string> = new Set(['severe', 'extreme']);

function NoticeCard({ notice }: { readonly notice: CmsNoticeItem }) {
  const lang = locale.value;
  const machine = notice.isMachine[lang as 'te' | 'hi'] === true;
  const severe = SEVERE.has(notice.severity);
  return (
    <li>
      <div class={severe ? 'card alert-banner' : 'card'} lang={lang}>
        <div class="weather__top">
          <span class="ghat-card__top">
            <span class={severe ? 'alert-banner__badge' : 'link-card__icon link-card__icon--navy'}>
              <Icon name="alert" size={16} />
            </span>
            <h3 class="card__title">{notice.title[lang]}</h3>
          </span>
          <MachineBadge isMachine={machine} />
        </div>
        <p class="card__meta">{notice.body[lang]}</p>
        <p class="stamp">
          <span>{t('state.source', { source: notice.source })}</span>
          <span>{t('links.checkedOn', { date: notice.verifiedOn })}</span>
        </p>
      </div>
    </li>
  );
}

export default function AlertsScreen() {
  const alerts = useLiveAlerts();
  const cmsState = useResource(cmsNoticesResource);
  const notices =
    cmsState.status === 'ready' && cmsState.data !== null ? cmsState.data : [];
  return (
    <>
      <ScreenHeader titleKey="alerts.title" subtitleKey="alerts.subtitle" />
      <section class="section" aria-labelledby="alerts-live-title">
        <h2 id="alerts-live-title" class="section__title">
          <Bi k="conditions.safety" />
        </h2>
        {alerts !== null && alerts.length > 0 ? (
          <AlertBanner alerts={alerts} flush />
        ) : (
          <p class="note note--flush">{t('conditions.noneVerified')}</p>
        )}
        <p class="note note--flush">{t('conditions.safetyNote')}</p>
      </section>
      {notices.length > 0 ? (
        <section class="section" aria-labelledby="cms-title">
          <h2 id="cms-title" class="section__title">
            <Bi k="alerts.cmsHeading" />
          </h2>
          <RevealList>
            {notices.map((notice) => (
              <NoticeCard key={notice.id} notice={notice} />
            ))}
          </RevealList>
        </section>
      ) : null}
      <section class="b-card" aria-labelledby="alerts-river-title">
        <h2 id="alerts-river-title" class="b-card__title">
          <Bi k="conditions.river" />
        </h2>
        <p class="note note--flush">{t('conditions.riverThresholds')}</p>
      </section>
    </>
  );
}
