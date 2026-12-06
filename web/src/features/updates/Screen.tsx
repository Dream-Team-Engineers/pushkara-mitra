import { useSignal } from '@preact/signals';
import { Bi } from '../../shared/ui/Bi';
import { hrefFor } from '../../app/router';
import type { UpdateFixture, UpdateKind } from '../../shared/data/fixtures';
import { updatesResource } from '../../shared/data/resources';
import { useLiveCulture } from '../../shared/data/culture';
import { useYouTubeVideos } from '../../shared/data/cms';
import { useLiveLandmarks, type LandmarkCategory } from '../../shared/data/landmarks';
import { useLiveNews } from '../../shared/data/news';
import { CULTURE_LINKS, SIGNIFICANCE } from '../../shared/data/sourceLinks';
import { formatDate, formatNumber, locale, t, type MessageKey } from '../../shared/i18n/i18n';
import { mapFocus } from '../../shared/map/focusTarget';
import { Icon } from '../../shared/ui/Icon';
import { LinkCards } from '../../shared/ui/LinkCards';
import { ChipGroup, type ChipOption } from '../../shared/ui/Chips';
import { ScreenHeader } from '../../shared/ui/Layout';
import { PanchangStrip } from '../../shared/ui/PanchangStrip';
import { PhotoCredit } from '../../shared/ui/PhotoCredit';
import { RevealList } from '../../shared/ui/motion/RevealList';
import { ResourceView } from '../../shared/ui/ResourceView';
import { SourceStamp } from '../../shared/ui/Status';
import { YouTubeEmbed } from '../../shared/ui/YouTubeEmbed';

type Tab = 'today' | 'news' | 'events' | 'rituals';

const TABS: readonly ChipOption<Tab>[] = [
  { value: 'today', label: 'updates.tab.today' },
  { value: 'news', label: 'updates.tab.news' },
  { value: 'events', label: 'updates.tab.events' },
  { value: 'rituals', label: 'updates.tab.rituals' },
];

const KIND_LABELS = {
  advisory: 'updates.kind.advisory',
  news: 'updates.kind.news',
  event: 'updates.kind.event',
  ritual: 'updates.kind.ritual',
} as const satisfies Record<UpdateKind, MessageKey>;

const TAB_KINDS: Readonly<Record<Tab, readonly UpdateKind[]>> = {
  today: ['advisory', 'news', 'event', 'ritual'],
  news: ['advisory', 'news'],
  events: ['event'],
  rituals: ['ritual'],
};

export function filterUpdates(items: readonly UpdateFixture[], tab: Tab): readonly UpdateFixture[] {
  return items.filter((item) => TAB_KINDS[tab].includes(item.kind));
}

function LiveNews() {
  const live = useLiveNews();
  if (live === null || live.length === 0) return null;
  return (
    <section class="section" aria-labelledby="live-news-title">
      <h2 id="live-news-title" class="section__title">
        <Bi k="news.heading" />
      </h2>
      <p class="note">{t('news.note')}</p>
      <RevealList>
        {live.map((item) => (
          <li key={item.id}>
            <details class="card ghat-card">
              <summary class="ghat-card__summary">
                <span class="ghat-card__top">
                  <span class="link-card__icon link-card__icon--navy">
                    <Icon name="news" />
                  </span>
                  <span class="card__title ghat-card__name">{item.title}</span>
                  {item.official === true ? (
                    <span class="badge">{t('news.officialBadge')}</span>
                  ) : null}
                </span>
                <span class="card__meta ghat-card__meta">
                  {t('news.age', {
                    source: item.source,
                    when: formatDate(Date.parse(item.publishedAt)),
                  })}
                </span>
              </summary>
              <div class="ghat-card__more">
                {item.summary === undefined || item.summary === null ? null : (
                  <p class="card__meta">{item.summary}</p>
                )}
                <a class="card__link" href={item.url} target="_blank" rel="noopener noreferrer">
                  <span>{t('news.readFull')}</span>
                  <Icon name="external" size={16} />
                </a>
              </div>
            </details>
          </li>
        ))}
      </RevealList>
    </section>
  );
}

const LANDMARK_CAT_LABELS = {
  temple: 'landmarks.cat.temple',
  heritage: 'landmarks.cat.heritage',
  ghat: 'landmarks.cat.ghat',
  town: 'landmarks.cat.town',
} as const satisfies Record<LandmarkCategory, MessageKey>;

function Landmarks() {
  const lang = locale.value;
  const items = useLiveLandmarks(lang);
  if (items === null || items.length === 0) return null;
  return (
    <section class="section" aria-labelledby="landmarks-title">
      <h2 id="landmarks-title" class="section__title">
        <Bi k="landmarks.heading" />
      </h2>
      <p class="note">{t('landmarks.note')}</p>
      <RevealList key={`landmarks-${lang}`}>
        {items.map((place) => (
          <li key={place.id} class="card ghat-card__more">
            {place.image === null ? null : <PhotoCredit image={place.image} />}
            <div class="weather__pills">
              <span class="badge">{t(LANDMARK_CAT_LABELS[place.category])}</span>
              {place.langFallback ? (
                <span class="badge badge--warn">{t('landmarks.englishFallback')}</span>
              ) : null}
              <span class="weather__pill">
                {t('stay.distanceFromGhat', { km: formatNumber(place.distanceKm) })}
              </span>
            </div>
            <h3 class="card__title" lang={place.lang}>
              {place.title}
            </h3>
            {place.description === null ? null : (
              <p class="card__meta" lang={place.lang}>
                {place.description}
              </p>
            )}
            <p class="card__meta" lang={place.lang}>
              {place.extract}
            </p>
            <p class="stamp">
              <span>{t('state.source', { source: place.source })}</span>
            </p>
            <div class="weather__pills">
              <a
                class="button button--secondary"
                href={hrefFor('map')}
                onClick={() => {
                  mapFocus.value = {
                    id: `landmark-${place.id}`,
                    name: place.title,
                    subtitle: place.description ?? t(LANDMARK_CAT_LABELS[place.category]),
                    lat: place.lat,
                    lng: place.lng,
                  };
                }}
              >
                <Icon name="map" size={18} />
                <span>{t('stay.osm.viewMap')}</span>
              </a>
              <a class="card__link" href={place.url} target="_blank" rel="noopener noreferrer">
                <span>{t('culture.wiki.readMore')}</span>
                <Icon name="external" size={16} />
              </a>
            </div>
          </li>
        ))}
      </RevealList>
    </section>
  );
}

export function Culture() {
  const lang = locale.value;
  const articles = useLiveCulture(lang);
  return (
    <section class="section" aria-labelledby="culture-title">
      <h2 id="culture-title" class="section__title">
        <Bi k="culture.heading" />
      </h2>
      <p class="note">{t('culture.note')}</p>
      {articles !== null && articles.length > 0 ? (
        <>
          <h3 class="section__title">
            <Bi k="culture.wiki.heading" />
          </h3>
          <p class="note">{t('culture.wiki.note')}</p>
          <RevealList key={`wiki-${lang}`}>
            {articles.map((article) => (
              <li key={article.id}>
                <details class="card ghat-card">
                  <summary class="ghat-card__summary">
                    <span class="ghat-card__top">
                      <span class="link-card__icon link-card__icon--navy">
                        <Icon name="book" />
                      </span>
                      <span class="card__title ghat-card__name" lang={article.lang}>
                        {article.title}
                      </span>
                    </span>
                    {article.description === null ? null : (
                      <span class="card__meta ghat-card__meta" lang={article.lang}>
                        {article.description}
                      </span>
                    )}
                  </summary>
                  <div class="ghat-card__more">
                    {article.image === undefined ? null : <PhotoCredit image={article.image} />}
                    <p class="card__meta" lang={article.lang}>
                      {article.extract}
                    </p>
                    <p class="stamp">
                      <span>{t('state.source', { source: article.source })}</span>
                    </p>
                    <a
                      class="card__link"
                      href={article.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <span>{t('culture.wiki.readMore')}</span>
                      <Icon name="external" size={16} />
                    </a>
                  </div>
                </details>
              </li>
            ))}
          </RevealList>
        </>
      ) : null}
      <ul class="card-list">
        {SIGNIFICANCE.map((note) => (
          <li key={note.id} class="card" lang={lang}>
            <p class="card__title">{note.text[lang]}</p>
            <p class="stamp">
              <span>{t('state.source', { source: note.source })}</span>
            </p>
          </li>
        ))}
      </ul>
      <details class="note">
        <summary>
          <Bi k="culture.more" />
        </summary>
        <LinkCards links={CULTURE_LINKS} />
      </details>
    </section>
  );
}

export function OfficialVideos() {
  const videos = useYouTubeVideos();
  if (videos === null || videos.length === 0) return null;
  return (
    <section class="section" aria-labelledby="official-videos-title">
      <h2 id="official-videos-title" class="section__title">
        <Bi k="updates.tab.events" />
      </h2>
      <ul class="card-list">
        {videos.map((v) => (
          <li key={v.id}>
            <YouTubeEmbed
              videoId={v.id}
              title={v.title}
              channelTitle={v.channel_title}
              publishedAt={v.published_at}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function UpdatesScreen() {
  const tab = useSignal<Tab>('today');
  const hasLiveNews = (useLiveNews()?.length ?? 0) > 0;
  const hasLiveCulture = (useLiveCulture(locale.value)?.length ?? 0) > 0;
  const hasLiveForTab =
    (tab.value === 'today' && (hasLiveNews || hasLiveCulture)) ||
    (tab.value === 'news' && hasLiveNews) ||
    (tab.value === 'rituals' && hasLiveCulture);
  return (
    <>
      <ScreenHeader titleKey="module.updates.title" subtitleKey="module.updates.subtitle" />
      <ChipGroup
        legend="updates.tab.legend"
        options={TABS}
        selected={tab.value}
        onSelect={(value) => {
          tab.value = value;
        }}
      />
      {tab.value === 'today' || tab.value === 'rituals' ? <PanchangStrip /> : null}
      {tab.value === 'today' || tab.value === 'news' ? <LiveNews /> : null}
      {tab.value === 'today' || tab.value === 'events' ? <OfficialVideos /> : null}
      {tab.value === 'today' || tab.value === 'rituals' ? (
        <>
          <Landmarks />
          <Culture />
        </>
      ) : null}
      <ResourceView
        resource={updatesResource}
        render={(items) => {
          const visible = filterUpdates(items, tab.value);
          if (visible.length === 0) {
            return hasLiveForTab ? null : <p class="note">{t('state.empty')}</p>;
          }
          return (
            <RevealList key={tab.value}>
              {visible.map((item) => (
                <li key={item.id} class="card">
                  <p class={`kind kind--${item.kind}`}>{t(KIND_LABELS[item.kind])}</p>
                  <h2 class="card__title">{item.title}</h2>
                  <p class="card__meta">{item.detail}</p>
                  <SourceStamp meta={item} />
                </li>
              ))}
            </RevealList>
          );
        }}
      />
      {tab.value === 'rituals' || tab.value === 'today' ? (
        <p class="note">
          <a href={hrefFor('partners')}>
            <Bi k="updates.findPandits" />
          </a>
        </p>
      ) : null}
      <p class="note">{t('updates.footer')}</p>
    </>
  );
}
