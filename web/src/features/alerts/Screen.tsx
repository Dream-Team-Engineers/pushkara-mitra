import { useLiveAlerts } from '../../shared/data/alerts';
import { t } from '../../shared/i18n/i18n';
import { AlertBanner } from '../../shared/ui/AlertBanner';
import { Bi } from '../../shared/ui/Bi';
import { ScreenHeader } from '../../shared/ui/Layout';

/**
 * Safety & Travel Alerts screen (/alerts): shows active NDMA SACHET / AP SDMA warnings and
 * CWC Godavari reference levels without requiring an external link-out.
 */
export default function AlertsScreen() {
  const alerts = useLiveAlerts();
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
      <section class="b-card" aria-labelledby="alerts-river-title">
        <h2 id="alerts-river-title" class="b-card__title">
          <Bi k="conditions.river" />
        </h2>
        <p class="note note--flush">{t('conditions.riverThresholds')}</p>
      </section>
    </>
  );
}

