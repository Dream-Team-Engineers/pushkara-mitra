import { helpPointsLiveResource, type LiveHelpPoint } from '../../shared/data/helpPoints';
import { helplinesResource, helpPointsResource } from '../../shared/data/resources';
import { useResource } from '../../shared/data/useResource';
import { useSignal } from '@preact/signals';
import type { HelplineKind, HelpPointKind } from '../../shared/data/fixtures';
import { FLAGS } from '../../shared/flags/flags';
import { t, type MessageKey } from '../../shared/i18n/i18n';
import { mapFocus } from '../../shared/map/focusTarget';
import { sharing } from '../../shared/group/groupClient';
import { hrefFor } from '../../app/router';
import { Bi } from '../../shared/ui/Bi';
import { Icon } from '../../shared/ui/Icon';
import { CallConfirm, HelplineList, LINE_LABELS } from './HelplineList';
import { SosAlert } from './SosAlert';
import { TopBar } from '../../shared/ui/Layout';
import { CountUp } from '../../shared/ui/motion/CountUp';
import { RevealList } from '../../shared/ui/motion/RevealList';
import { ResourceView } from '../../shared/ui/ResourceView';
import { Skeleton, SourceStamp } from '../../shared/ui/Status';

/**
 * Emergency / Help. The big SOS button calls 112 after a confirmation. While the flag `sosDispatch`
 * is off (the literal `false` in v1) nothing is sent to staff; when it is on, SosAlert under the call
 * buttons also alerts the staff desk (ADR 0015). The screen offers confirmed one-tap calls, the helpline list, the group link and help points.
 * Helpline numbers appear only from owner-approved, officially sourced data; each can be called
 * only after an explicit confirmation (HelplineList). The app never replaces police, ambulance or
 * any government service.
 */
/** Widened from the literal `false` so the screen keeps the branch for when the owner turns it on. */
const SOS_DISPATCH: boolean = FLAGS.sosDispatch;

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
          <span class="link-card__icon">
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

/** The design's filled police badge. */
function Badge() {
  return (
    <svg width="32" height="32" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 2l8 3v7c0 5-3.5 8-8 10-4.5-2-8-5-8-10V5z" fill="#e39a1c" />
      <path d="M12 7.5l1.3 2.7 3 .4-2.2 2.1.5 3-2.6-1.4-2.6 1.4.5-3-2.2-2.1 3-.4z" fill="#fff3d6" />
    </svg>
  );
}

/** A number is dialled only after the confirmation that names it. */
function SosPanel() {
  const state = useResource(helplinesResource);
  const lines = state.status === 'ready' ? state.data : [];
  const calling = useSignal<{ kind: HelplineKind; number: string } | null>(null);
  const find = (...kinds: readonly HelplineKind[]) =>
    kinds
      .map((kind) => lines.find((line) => line.kind === kind && line.number !== null))
      .find((line) => line !== undefined);
  const call = (kind: HelplineKind, number: string | null | undefined): void => {
    if (typeof number === 'string') calling.value = { kind, number };
  };
  const emergency = find('emergency');
  const medical = find('medical', 'ambulance');
  const police = find('police');
  const contacts = [find('localControl', 'control'), emergency].filter(
    (line) => line !== undefined,
  );
  return (
    <>
      <button
        type="button"
        class="fg-sos"
        aria-label={t('fg.sos.button')}
        onClick={() => {
          call('emergency', emergency?.number ?? '112');
        }}
      >
        <img src="/design/sos-art.webp" width={390} height={186} alt="" aria-hidden="true" />
      </button>
      <p class="fg-sos__caption">{t('fg.sos.help')}</p>
      <div class="fg-sos-tiles">
        <button
          type="button"
          onClick={() => {
            call(medical?.kind ?? 'emergency', medical?.number ?? '112');
          }}
        >
          <Icon name="plus" size={32} />
          <span>{t('fg.sos.medical')}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            call(police?.kind ?? 'emergency', police?.number ?? '112');
          }}
        >
          <Badge />
          <span>{t('fg.sos.police')}</span>
        </button>
        <a href={hrefFor('partners')}>
          <Icon name="group" size={32} />
          <span>{t('fg.sos.volunteer')}</span>
        </a>
      </div>
      {FLAGS.geolocation ? (
        <a class="fg-card fg-line-card fg-share" href={hrefFor('group')}>
          <span class="fg-chip-icon fg-chip-icon--round fg-chip-icon--green">
            <Icon name="pin" size={22} />
          </span>
          <span class="fg-line-card__text">
            <b>{t('fg.sos.shareTitle')}</b>
            <small>{t('fg.sos.shareSub')}</small>
          </span>
          <span class={sharing.value ? 'fg-toggle is-on' : 'fg-toggle'} aria-hidden="true" />
        </a>
      ) : null}
      {contacts.length === 0 ? null : (
        <div class="fg-contacts">
          <h2 class="section__title">{t('fg.sos.contacts')}</h2>
          {contacts.map((line) => (
            <button
              key={line.id}
              type="button"
              class="fg-card fg-line-card"
              onClick={() => {
                call(line.kind, line.number);
              }}
            >
              <span class="fg-chip-icon fg-chip-icon--round">
                <Icon name="phone" size={20} />
              </span>
              <span class="fg-line-card__text">
                <b>{t(line.kind === 'localControl' ? 'fg.sos.control' : LINE_LABELS[line.kind])}</b>
                <small>{line.number}</small>
              </span>
              <span class="fg-chip-icon fg-chip-icon--round">
                <Icon name="phone" size={20} />
              </span>
            </button>
          ))}
        </div>
      )}
      {calling.value === null ? null : (
        <CallConfirm
          kind={calling.value.kind}
          number={calling.value.number}
          onClose={() => {
            calling.value = null;
          }}
        />
      )}
    </>
  );
}

export default function HelpScreen() {
  const liveState = useResource(helpPointsLiveResource);
  const livePoints = liveState.status === 'ready' ? (liveState.data ?? []) : [];
  // The drawing ends at the contacts; the full lists open from the button in the top bar.
  const more = useSignal(false);
  return (
    <>
      <TopBar title={t('fg.sos.title')}>
        <button
          type="button"
          class="fg-icon-button"
          aria-label={t('fg.fold.help')}
          aria-expanded={more.value}
          aria-controls="help-more"
          onClick={() => {
            more.value = !more.value;
          }}
        >
          <Icon name="question" size={22} />
        </button>
      </TopBar>
      <SosPanel />
      {SOS_DISPATCH ? <SosAlert /> : null}
      <div id="help-more" hidden={!more.value}>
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
      </div>
      <p class="disclaimer">
        <Bi k="module.help.noDispatch" stacked />
      </p>
    </>
  );
}
