import { hrefFor } from '../../app/router';
import type { TransitHub } from '../../shared/data/travel';
import { t, type MessageKey } from '../../shared/i18n/i18n';
import { mapFocus } from '../../shared/map/focusTarget';
import type { TravelMode } from '../../shared/data/fixtures';
import { Icon, type IconName } from '../../shared/ui/Icon';
import { CountUp } from '../../shared/ui/motion/CountUp';

const MODE_ICON: Readonly<Record<TravelMode, IconName>> = {
  train: 'train',
  bus: 'bus',
  flight: 'plane',
};

const MODE_LABEL: Readonly<Record<TravelMode, MessageKey>> = {
  train: 'travel.mode.train',
  bus: 'travel.mode.bus',
  flight: 'travel.mode.flight',
};

export function HubCard({ hub }: { readonly hub: TransitHub }) {
  const subtitle = `${t(MODE_LABEL[hub.mode])}${hub.code === null ? '' : ` · ${hub.code}`} · ${hub.distanceKm.toFixed(1)} km`;
  return (
    <li class="card" data-flip-id={hub.id}>
      <div class="weather__top">
        <span class="ghat-card__top">
          <span class="link-card__icon link-card__icon--navy">
            <Icon name={MODE_ICON[hub.mode]} />
          </span>
          <h3 class="card__title">{hub.name}</h3>
        </span>
        <span class="weather__pill">
          {hub.code === null ? null : `${hub.code} · `}
          <CountUp value={hub.distanceKm} decimals={1} suffix=" km" />
        </span>
      </div>
      <p class="stamp">
        <span>{t('state.source', { source: hub.source })}</span>
      </p>
      <a
        class="button button--secondary"
        href={hrefFor('map')}
        onClick={() => {
          mapFocus.value = {
            id: hub.id,
            name: hub.name,
            subtitle,
            lat: hub.lat,
            lng: hub.lng,
          };
        }}
      >
        <Icon name="map" size={18} />
        <span>{t('stay.osm.viewMap')}</span>
      </a>
    </li>
  );
}
