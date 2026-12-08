import { useLiveAlerts } from '../../shared/data/alerts';
import { cmsNoticesResource, type CmsNoticeItem } from '../../shared/data/cms';
import { hrefFor } from '../../app/router';
import { GROUP_MESSAGES } from '../../shared/flags/flags';
import { GroupNotifications } from './GroupNotifications';
import { locale, pair, t } from '../../shared/i18n/i18n';
import { AlertBanner } from '../../shared/ui/AlertBanner';
import { Bi } from '../../shared/ui/Bi';
import { Icon } from '../../shared/ui/Icon';
import { MachineBadge } from '../../shared/ui/MachineBadge';
import { LanguageButton } from '../../shared/ui/LanguageSheet';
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
  const machine = lang !== 'en' && notice.isMachine[lang];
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

/** Messages from the pilgrim's group; an empty card while group messages are off. */
function Notifications() {
  return (
    <section class="section" aria-labelledby="alerts-group-title">
      <h2 id="alerts-group-title" class="sf-heading">
        <Icon name="bell" size={22} />
        <Bi k="fg.profile.notifications" />
      </h2>
      {GROUP_MESSAGES ? (
        <GroupNotifications />
      ) : (
        <a class="sf-group" href={hrefFor('group')}>
          <span class="sf-river__badge">
            <Icon name="chat" size={24} />
          </span>
          <span>
            <b>{t('alerts.noNotifications')}</b>
            <small>{t('alerts.notificationsSoon')}</small>
          </span>
          <Icon name="next" size={16} />
        </a>
      )}
    </section>
  );
}

/** The drawing's own header: brand and language, Back, then the title beside the temple steps. */
function SafetyHeader() {
  return (
    <div class="sf-head">
      <img class="sf-head__mandala" src="/design/home/mandala.webp" alt="" aria-hidden="true" />
      <div class="sf-head__top">
        <p class="sf-brand">
          <img src="/design/home/logo-mark.webp" width={280} height={166} alt="" />
          <span>{t('app.name')}</span>
        </p>
        <LanguageButton />
      </div>
      <a class="sf-back" href={hrefFor('home')}>
        <Icon name="back" size={20} />
        <span>{t('nav.back')}</span>
      </a>
      <div class="sf-head__title">
        <img src="/design/safety-head.webp" width={432} height={244} alt="" aria-hidden="true" />
        <h1 id="screen-title" tabIndex={-1}>
          {t('alerts.title')}
        </h1>
        <p>{pair('alerts.title').secondary ?? t('alerts.subtitle')}</p>
      </div>
    </div>
  );
}

export default function AlertsScreen() {
  const alerts = useLiveAlerts();
  const cmsState = useResource(cmsNoticesResource);
  const notices = cmsState.status === 'ready' && cmsState.data !== null ? cmsState.data : [];
  return (
    <>
      <SafetyHeader />
      <section class="section" aria-labelledby="alerts-live-title">
        <h2 id="alerts-live-title" class="sf-heading">
          <Icon name="megaphone" size={24} />
          <Bi k="conditions.safety" />
        </h2>
        {alerts !== null && alerts.length > 0 ? (
          <>
            <AlertBanner alerts={alerts} flush />
            <p class="note note--flush">{t('conditions.safetyNote')}</p>
          </>
        ) : (
          <div class="sf-none">
            <img src="/design/safety-shield.webp" width={212} height={122} alt="" />
            <div>
              <h3>{t('conditions.noneVerified')}</h3>
              <p>{t('conditions.safetyNote')}</p>
            </div>
          </div>
        )}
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
      <Notifications />
      <section class="sf-river" aria-labelledby="alerts-river-title">
        <h2 id="alerts-river-title">
          <span class="sf-river__badge">
            <Icon name="waves" size={26} />
          </span>
          <Bi k="conditions.river" />
        </h2>
        <div class="sf-river__body">
          <div>
            <p>{t('alerts.riverLevels')}</p>
            <p class="sf-river__pending">
              <Icon name="info" size={20} />
              <span>{t('alerts.riverPending')}</span>
            </p>
          </div>
          <img src="/design/safety-gauge.webp" width={190} height={200} alt="" />
        </div>
      </section>
    </>
  );
}
