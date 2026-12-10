import { useId } from 'preact/hooks';
import { directionsUrl, TOURISM_SPOTS } from '../data/tourism';
import { locale, t } from '../i18n/i18n';
import { Icon } from './Icon';

/**
 * Tourism specials: a photo, a short description and a Google Maps directions link for each spot.
 * No location is read; the link searches by place name. NEEDS REVIEW (OQ-076).
 */
export function TourismSpots() {
  const titleId = useId();
  const lang = locale.value;
  return (
    <section class="section" aria-labelledby={titleId}>
      <h2 id={titleId} class="section__title">
        {t('travel.tourism.title')}
      </h2>
      <p class="note">{t('travel.tourism.note')}</p>
      <ul class="card-list">
        {TOURISM_SPOTS.map((spot) => (
          <li key={spot.id} class="card fg-spot">
            <img src={spot.photo.src} alt="" aria-hidden="true" loading="lazy" decoding="async" />
            <h3 class="card__title">{spot.name}</h3>
            <p class="card__meta" lang={lang}>
              {spot.description[lang]}
            </p>
            <p class="stamp">
              <a href={spot.photo.page} target="_blank" rel="noopener noreferrer">
                {t('travel.tourism.photo', {
                  artist: spot.photo.artist,
                  license: spot.photo.license,
                })}
              </a>
            </p>
            <a
              class="button button--secondary"
              href={directionsUrl(spot)}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Icon name="map" size={18} />
              <span>{t('travel.tourism.directions')}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
