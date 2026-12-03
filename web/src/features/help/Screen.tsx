import { helpPointsLiveResource, type LiveHelpPoint } from '../../shared/data/helpPoints';
import { helplinesResource, helpPointsResource } from '../../shared/data/resources';
import { useResource } from '../../shared/data/useResource';
import type { HelpPointKind } from '../../shared/data/fixtures';
import { t, type MessageKey } from '../../shared/i18n/i18n';
import { mapFocus } from '../../shared/map/focusTarget';
import { hrefFor } from '../../app/router';
import { Bi } from '../../shared/ui/Bi';
import { Icon } from '../../shared/ui/Icon';
import { EmergencyCall, HelplineList } from './HelplineList';
import { PrototypeBanner, ScreenHeader } from '../../shared/ui/Layout';
import { CountUp } from '../../shared/ui/motion/CountUp';
import { RevealList } from '../../shared/ui/motion/RevealList';
import { ResourceView } from '../../shared/ui/ResourceView';
import { Skeleton, SourceStamp } from '../../shared/ui/Status';

/**
 * Emergency / Help (flag `sosDispatch` is off). The SOS control is inert and nothing is dispatched.
 * Helpline numbers appear only from owner-approved, officially sourced data; each can be called
 * only after an explicit confirmation (HelplineList). The app never replaces police, ambulance or
 * any government service.
 */
const POINT_LABELS = {
  firstAid: 'help.point.firstAid',
  police: 'help.point.police',
  lost: 'help.point.lost',
} as const satisfies Record<HelpPointKind, MessageKey>;

function LivePointCard({ point }: { readonly point: LiveHelpPoint }) {
  const subtitle = `${t(POINT_LABELS[point.kind])}${point.area === null ? '' : ` · ${point.area}`} · ${point.distanceKm.toFixed(1)} km`;
  return (
    <li class="card">
      <div class="weather__top">
        <span class="ghat-card__top">
          <span class="link-card__icon link-card__icon--navy">
            <Icon name={point.kind === 'police' ? 'shield' : 'hospital'} />
          </span>
          <h3 class="card__title">{point.name}</h3>
        </span>
        <span class="weather__pill">
          <CountUp value={point.distanceKm} decimals={1} suffix=" km" />
        </span>
      </div>
      <p class="card__meta">
        {t(POINT_LABELS[point.kind])}
        {point.area === null ? '' : ` · ${point.area}`}
      </p>
      <p class="stamp">
        <span>{t('state.source', { source: point.source })}</span>
      </p>
      <a
        class="button button--secondary"
        href={hrefFor('map')}
        onClick={() => {
          mapFocus.value = {
            id: point.id,
            name: point.name,
            subtitle,
            lat: point.lat,
            lng: point.lng,
          };
        }}
      >
        <Icon name="map" size={18} />
        <span>{t('stay.osm.viewMap')}</span>
      </a>
    </li>
  );
}

export default function HelpScreen() {
  const liveState = useResource(helpPointsLiveResource);
  const livePoints = liveState.status === 'ready' ? (liveState.data ?? []) : [];
  return (
    <>
      <ScreenHeader titleKey="module.help.title" subtitleKey="module.help.subtitle" />
      <PrototypeBanner />
      <section class="sos" aria-labelledby="sos-title">
        <h2 id="sos-title" class="visually-hidden">
          SOS
        </h2>
        <button type="button" class="sos__button" disabled aria-describedby="sos-note">
          <Bi k="help.sos.button" />
        </button>
        <EmergencyCall />
        <p id="sos-note" class="note note--flush">
          {t('help.sos.inactive')}
        </p>
      </section>
      <ul class="card-list card-list--flush help-rows">
        <li>
          <a class="card link-card" href={hrefFor('map')}>
            <span class="link-card__icon">
              <Icon name="hospital" />
            </span>
            <span class="link-card__body">
              <span class="card__title">{t('help.row.points.title')}</span>
              <span class="card__meta">{t('help.row.points.sub')}</span>
            </span>
          </a>
        </li>
        <li>
          <a class="card link-card" href={hrefFor('group')}>
            <span class="link-card__icon">
              <Icon name="group" />
            </span>
            <span class="link-card__body">
              <span class="card__title">{t('help.row.lost.title')}</span>
              <span class="card__meta">{t('help.row.lost.sub')}</span>
            </span>
          </a>
        </li>
      </ul>
      <section class="section" aria-labelledby="lines-title">
        <h2 id="lines-title" class="section__title">
          <Bi k="help.numbers.title" />
        </h2>
        <ResourceView
          resource={helplinesResource}
          render={(lines) => (
            <>
              {lines.some((line) => line.number === null) ? (
                <p class="note note--flush">{t('help.numbers.pending')}</p>
              ) : null}
              <HelplineList lines={lines} />
            </>
          )}
        />
      </section>
      <section class="section" aria-labelledby="kin-title">
        <h2 id="kin-title" class="section__title">
          <Bi k="help.kin.title" />
        </h2>
        <p class="note note--flush">{t('help.kin.note')}</p>
      </section>
      <section class="section" aria-labelledby="points-title">
        <h2 id="points-title" class="section__title">
          <Bi k="help.points.title" />
        </h2>
        {livePoints.length > 0 ? (
          <>
            <p class="note note--flush">{t('help.osm.note')}</p>
            <RevealList class="card-list card-list--flush">
              {livePoints.map((point) => (
                <LivePointCard key={point.id} point={point} />
              ))}
            </RevealList>
          </>
        ) : liveState.status === 'loading' ? (
          <Skeleton rows={3} />
        ) : null}
        <ResourceView
          resource={helpPointsResource}
          render={(points) =>
            points.length === 0 && livePoints.length > 0 ? null : (
              <ul class="card-list card-list--flush">
                {points.map((point) => (
                  <li key={point.id} class="card">
                    <p class="card__title">{t(POINT_LABELS[point.kind])}</p>
                    <p class="card__meta">
                      {point.ghat} · {point.distance}
                    </p>
                    <SourceStamp meta={point} />
                  </li>
                ))}
              </ul>
            )
          }
        />
      </section>
      <p class="disclaimer">
        <Bi k="module.help.noDispatch" stacked />
      </p>
    </>
  );
}
