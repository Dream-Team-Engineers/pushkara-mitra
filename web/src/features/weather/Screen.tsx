import { hrefFor } from '../../app/router';
import { t } from '../../shared/i18n/i18n';
import { Icon } from '../../shared/ui/Icon';
import { WeatherCard } from './WeatherCard';

/**
 * Weather page (/weather), kept for old links and for the language and install flows: the same
 * card the Home weather tile opens as a pop-up.
 */
export default function WeatherScreen() {
  return (
    <>
      <a class="sf-back sf-back--page" href={hrefFor('home')}>
        <Icon name="back" size={20} />
        <span>{t('nav.back')}</span>
      </a>
      <h1 id="screen-title" class="visually-hidden" tabIndex={-1}>
        {t('weather.page.title')}
      </h1>
      <WeatherCard />
    </>
  );
}
