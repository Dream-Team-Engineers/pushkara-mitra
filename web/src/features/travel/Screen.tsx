import { useSignal } from '@preact/signals';
import { SHOW_SAMPLES, TRAVEL_GUIDE } from '../../shared/flags/flags';
import { Bi } from '../../shared/ui/Bi';
import { hrefFor } from '../../app/router';
import type { TravelFixture, TravelMode } from '../../shared/data/fixtures';
import { travelResource } from '../../shared/data/resources';
import { TRAVEL_LINKS } from '../../shared/data/sourceLinks';
import { travelLiveResource, type TransitHub } from '../../shared/data/travel';
import { useResource } from '../../shared/data/useResource';
import { t } from '../../shared/i18n/i18n';
import { LinkCards } from '../../shared/ui/LinkCards';
import { ChipGroup, type ChipOption } from '../../shared/ui/Chips';
import { ScreenHeader } from '../../shared/ui/Layout';
import { FlipList } from '../../shared/ui/motion/FlipList';
import { RevealList } from '../../shared/ui/motion/RevealList';
import { ResourceView } from '../../shared/ui/ResourceView';
import { Skeleton, SourceStamp } from '../../shared/ui/Status';
import { HubCard } from './HubCard';
import TravelGuide from './TravelGuide';

const MODES: readonly ChipOption<TravelMode>[] = [
  { value: 'train', label: 'travel.mode.train' },
  { value: 'bus', label: 'travel.mode.bus' },
  { value: 'flight', label: 'travel.mode.flight' },
];

export function filterTravel(
  items: readonly TravelFixture[],
  mode: TravelMode,
  from: string,
): readonly TravelFixture[] {
  const needle = from.trim().toLowerCase();
  return items.filter(
    (item) => item.mode === mode && (needle === '' || item.from.toLowerCase().includes(needle)),
  );
}

export function filterTransitHubs(
  items: readonly TransitHub[],
  mode: TravelMode,
  query: string,
): readonly TransitHub[] {
  const needle = query.trim().toLowerCase();
  return items.filter(
    (hub) =>
      hub.mode === mode &&
      (needle === '' ||
        hub.name.toLowerCase().includes(needle) ||
        (hub.code !== null && hub.code.toLowerCase().includes(needle))),
  );
}

/** The previous Travel screen. Kept unchanged as the rollback target (see vite.config.ts). */
function LegacyTravelScreen() {
  const mode = useSignal<TravelMode>('train');
  const from = useSignal('');
  const liveState = useResource(travelLiveResource);
  const liveHubs = liveState.status === 'ready' ? liveState.data : null;
  const visibleHubs = liveHubs === null ? [] : filterTransitHubs(liveHubs, mode.value, from.value);

  return (
    <>
      <ScreenHeader titleKey="module.travel.title" subtitleKey="module.travel.subtitle" />
      {liveHubs !== null || SHOW_SAMPLES ? (
        <>
          <ChipGroup
            legend="travel.mode.legend"
            options={MODES}
            selected={mode.value}
            onSelect={(value) => {
              mode.value = value;
            }}
          />
          <div class="field">
            <label for="travel-from">
              <Bi k="travel.hubs.search" />
            </label>
            <input
              id="travel-from"
              type="text"
              autocomplete="off"
              value={from.value}
              onInput={(event) => {
                from.value = event.currentTarget.value;
              }}
            />
          </div>
        </>
      ) : null}
      {liveHubs !== null && liveHubs.length > 0 ? (
        <section class="section" aria-labelledby="travel-hubs-title">
          <h2 id="travel-hubs-title" class="section__title">
            <Bi k="travel.hubs.heading" />
          </h2>
          <p class="note">{t('travel.hubs.note')}</p>
          {visibleHubs.length === 0 ? (
            <p class="note">{t('travel.hubs.empty')}</p>
          ) : (
            <FlipList orderKey={`${mode.value}:${visibleHubs.map((h) => h.id).join(',')}`}>
              {visibleHubs.map((hub) => (
                <HubCard key={hub.id} hub={hub} />
              ))}
            </FlipList>
          )}
        </section>
      ) : liveState.status === 'loading' && !SHOW_SAMPLES ? (
        <Skeleton rows={3} />
      ) : null}
      {/* Sample schedule rows for non-production preview (OQ-044). */}
      {SHOW_SAMPLES ? (
        <>
          <p class="note">{t('travel.sample')}</p>
          <ResourceView
            resource={travelResource}
            render={(items) => {
              const rows = filterTravel(items, mode.value, from.value);
              return rows.length === 0 ? (
                <p class="note">{t('travel.noRows')}</p>
              ) : (
                <RevealList key={`${mode.value}-${from.value}`}>
                  {rows.map((row) => (
                    <li key={row.id} class="card">
                      <h2 class="card__title">{row.name}</h2>
                      <p class="card__meta">
                        {row.from} – {row.to}
                      </p>
                      <p class="card__meta">
                        {t('travel.dep', { time: row.departs })} ·{' '}
                        {t('travel.arr', { time: row.arrives })}
                      </p>
                      <SourceStamp meta={row} />
                    </li>
                  ))}
                </RevealList>
              );
            }}
          />
        </>
      ) : null}
      <section class="section" aria-labelledby="reach-title">
        <h2 id="reach-title" class="section__title">
          <Bi k="travel.reach.title" />
        </h2>
        <ol class="steps">
          <li>
            {t('travel.reach.station')}: {t('state.tbc')}
          </li>
          <li>
            {t('travel.reach.shuttle')}: {t('state.tbc')}
          </li>
          <li>
            {t('travel.reach.walk')}: {t('state.tbc')}
          </li>
        </ol>
        <a class="button button--secondary" href={hrefFor('map')}>
          <Bi k="travel.routeOnMap" />
        </a>
      </section>
      <details class="note" open={liveState.status !== 'loading' && liveHubs === null}>
        <summary>
          <Bi k="links.travel.heading" />
        </summary>
        <p class="note">{t('links.travel.note')}</p>
        <LinkCards links={TRAVEL_LINKS} />
      </details>
    </>
  );
}

export default function TravelScreen() {
  return TRAVEL_GUIDE ? <TravelGuide /> : <LegacyTravelScreen />;
}
