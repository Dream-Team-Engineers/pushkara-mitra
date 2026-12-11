import { useSignal } from '@preact/signals';
import { useId } from 'preact/hooks';
import { Bi } from '../../shared/ui/Bi';
import { hrefFor } from '../../app/router';
import type { PublicMeta } from '../../shared/data/contracts';
import type { UpdateFixture, UpdateKind } from '../../shared/data/fixtures';
import { updatesResource } from '../../shared/data/resources';
import { useLiveCulture } from '../../shared/data/culture';
import { useYouTubeVideos } from '../../shared/data/cms';
import { useLiveLandmarks, type LandmarkCategory } from '../../shared/data/landmarks';
import { useLiveNews, type NewsItem } from '../../shared/data/news';
import { now } from '../../shared/data/time';
import { CULTURE_LINKS, DAILY_HARATHI, SIGNIFICANCE } from '../../shared/data/sourceLinks';
import {
  formatClock,
  formatDate,
  formatNumber,
  locale,
  t,
  type MessageKey,
} from '../../shared/i18n/i18n';
import {
  groupByDay,
  ofKind,
  PROGRAMME,
  startOf,
  type ProgrammeItem,
} from '../../shared/data/programme';
import { mapFocus } from '../../shared/map/focusTarget';
import { Icon, type IconName } from '../../shared/ui/Icon';
import { LinkCards } from '../../shared/ui/LinkCards';
import { LanguageButton } from '../../shared/ui/LanguageSheet';
import { PanchangStrip } from '../../shared/ui/PanchangStrip';
import { PhotoCredit } from '../../shared/ui/PhotoCredit';
import { RevealList } from '../../shared/ui/motion/RevealList';
import { TourismSpots } from '../../shared/ui/TourismSpots';
import { ResourceView } from '../../shared/ui/ResourceView';
import { YouTubeEmbed } from '../../shared/ui/YouTubeEmbed';

type Tab = 'today' | 'news' | 'events' | 'rituals';

/** Pictures cut from the owner's Culture / News drawing (web/public/design/cu). Decoration only. */
const ART = '/design/cu';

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

/** "10 min. ago", in the reader's language; older than a month falls back to the date. */
function ago(iso: string): string {
  const at = Date.parse(iso);
  const minutes = Math.max(1, Math.round((now.value - at) / 60_000));
  const format = new Intl.RelativeTimeFormat(`${locale.value}-IN`, {
    numeric: 'auto',
    style: 'short',
  });
  if (minutes < 60) return format.format(-minutes, 'minute');
  if (minutes < 60 * 24) return format.format(-Math.round(minutes / 60), 'hour');
  if (minutes < 60 * 24 * 30) return format.format(-Math.round(minutes / (60 * 24)), 'day');
  return formatDate(at);
}

/** Source, and the verification state, of one item: sample and unverified items say so. */
function Chips({ meta }: { readonly meta: PublicMeta }) {
  return (
    <span class="cu-chips">
      {meta.synthetic ? (
        <span class="cu-chip cu-chip--sample">{t('state.synthetic')}</span>
      ) : (
        <>
          <span class="cu-chip">{t('state.source', { source: meta.source })}</span>
          <span class="cu-chip">
            {t('state.updatedOn', { date: formatDate(Date.parse(meta.updatedAt)) })}
          </span>
        </>
      )}
      {meta.status === 'unverified' ? (
        <span class="cu-chip cu-chip--warn">{t('state.unverified')}</span>
      ) : null}
      {meta.status === 'stale' ? (
        <span class="cu-chip cu-chip--warn">{t('state.stale')}</span>
      ) : null}
    </span>
  );
}

/** A section title with its icon, a gold rule, and "View All" where there is more on another tab. */
function SectionHead({
  icon,
  title,
  titleId,
  onAll,
}: {
  readonly icon: string;
  readonly title: MessageKey;
  readonly titleId: string;
  readonly onAll?: (() => void) | undefined;
}) {
  return (
    <div class="cu-sec__head">
      <img src={`${ART}/${icon}.webp`} width={36} height={36} alt="" aria-hidden="true" />
      <h2 id={titleId}>{t(title)}</h2>
      {onAll === undefined ? null : (
        <button type="button" class="cu-sec__all" onClick={onAll}>
          {t('fg.home.viewAll')}
          <span aria-hidden="true">→</span>
        </button>
      )}
    </div>
  );
}

interface Headline {
  readonly id: string;
  readonly title: string;
  readonly href: string | null;
  readonly meta: string | null;
  readonly official: boolean;
  readonly stamp: UpdateFixture | null;
}

function fromNews(item: NewsItem): Headline {
  return {
    id: item.id,
    title: item.title,
    href: item.url,
    meta: t('news.age', { source: item.source, when: ago(item.publishedAt) }),
    official: item.official === true,
    stamp: null,
  };
}

function fromFixture(item: UpdateFixture): Headline {
  return {
    id: item.id,
    title: item.title,
    href: null,
    meta: item.detail,
    official: false,
    stamp: item,
  };
}

/** Advisories first, then live headlines (or the labelled samples when there are none). */
function headlinesFor(
  live: readonly NewsItem[] | null,
  fixtures: readonly UpdateFixture[],
  tab: Tab,
): readonly Headline[] {
  const advisories = fixtures.filter((item) => item.kind === 'advisory').map(fromFixture);
  const news =
    live !== null && live.length > 0
      ? live.map(fromNews)
      : fixtures.filter((item) => item.kind === 'news').map(fromFixture);
  return [...advisories, ...(tab === 'today' ? news.slice(0, 2) : news)];
}

function HeadlineRow({ item, index }: { readonly item: Headline; readonly index: number }) {
  const body = (
    <>
      <img
        class="cu-row__thumb"
        src={`${ART}/news-${String((index % 2) + 1)}.webp`}
        width={141}
        height={68}
        alt=""
        aria-hidden="true"
        loading="lazy"
        decoding="async"
      />
      <span class="cu-row__text">
        <b>{item.title}</b>
        {item.meta === null ? null : <small>{item.meta}</small>}
        {item.official ? (
          <span class="cu-chips">
            <span class="cu-chip cu-chip--sample">{t('news.officialBadge')}</span>
          </span>
        ) : null}
        {item.stamp === null ? null : <Chips meta={item.stamp} />}
      </span>
      {item.href === null ? null : (
        <>
          <span class="visually-hidden">{t('news.readFull')}</span>
          <Icon name="external" size={22} />
        </>
      )}
    </>
  );
  return item.href === null ? (
    <div class="fg-card cu-row">{body}</div>
  ) : (
    <a class="fg-card cu-row" href={item.href} target="_blank" rel="noopener noreferrer">
      {body}
    </a>
  );
}

function Headlines({
  items,
  onAll,
}: {
  readonly items: readonly Headline[];
  readonly onAll?: (() => void) | undefined;
}) {
  const titleId = useId();
  if (items.length === 0) return null;
  return (
    <section class="cu-sec" aria-labelledby={titleId}>
      <SectionHead icon="sec-news" title="fg.cu.headlines" titleId={titleId} onAll={onAll} />
      <p class="cu-sec__note">{t('news.note')}</p>
      <RevealList class="cu-list">
        {items.map((item, index) => (
          <li key={item.id}>
            <HeadlineRow item={item} index={index} />
          </li>
        ))}
      </RevealList>
    </section>
  );
}

function UpdateCard({ item, art }: { readonly item: UpdateFixture; readonly art: string }) {
  return (
    <article class="fg-card cu-card">
      <img
        class="cu-card__thumb"
        src={`${ART}/${art}.webp`}
        width={141}
        height={135}
        alt=""
        aria-hidden="true"
        loading="lazy"
        decoding="async"
      />
      <div class="cu-card__body">
        <span class={`cu-tag cu-tag--${item.kind}`}>{t(KIND_LABELS[item.kind])}</span>
        <h3>{item.title}</h3>
        <p class="cu-line">
          <Icon name="pin" size={16} />
          <span>{item.place ?? item.detail}</span>
        </p>
        {item.when === undefined ? null : (
          <p class="cu-line">
            <Icon name="calendar" size={16} />
            <span>{item.when}</span>
          </p>
        )}
        <Chips meta={item} />
      </div>
    </article>
  );
}

function Cards({
  items,
  icon,
  title,
  arts,
  onAll,
  columns,
}: {
  readonly items: readonly UpdateFixture[];
  readonly icon: string;
  readonly title: MessageKey;
  readonly arts: readonly string[];
  readonly onAll?: (() => void) | undefined;
  readonly columns: boolean;
}) {
  const titleId = useId();
  if (items.length === 0) return null;
  return (
    <section class="cu-sec" aria-labelledby={titleId}>
      <SectionHead icon={icon} title={title} titleId={titleId} onAll={onAll} />
      <RevealList class={columns ? 'cu-grid cu-grid--2' : 'cu-grid'}>
        {items.map((item, index) => (
          <li key={item.id}>
            <UpdateCard item={item} art={arts[index % arts.length] ?? 'event-1'} />
          </li>
        ))}
      </RevealList>
    </section>
  );
}

function Pandits() {
  const titleId = useId();
  return (
    <section class="cu-pandits" aria-labelledby={titleId}>
      <img src={`${ART}/pandit.webp`} width={60} height={54} alt="" aria-hidden="true" />
      <div>
        <h2 id={titleId}>{t('fg.cu.panditsTitle')}</h2>
        <p>{t('fg.cu.panditsText')}</p>
      </div>
      <a class="cu-pandits__cta" href={hrefFor('partners')}>
        {t('fg.cu.panditsCta')}
        <span aria-hidden="true">→</span>
      </a>
    </section>
  );
}

function Header() {
  return (
    <header class="cu-head">
      <img
        class="cu-head__art"
        src={`${ART}/head.webp`}
        width={476}
        height={122}
        alt=""
        aria-hidden="true"
      />
      <div class="cu-head__bar">
        <a class="fg-round" href={hrefFor('home')} aria-label={t('nav.back')}>
          <Icon name="back" size={20} />
        </a>
        <p class="fg-brand">
          <img src="/design/home/logo-mark.webp" width={280} height={166} alt="" />
          <span>{t('app.name')}</span>
        </p>
        <LanguageButton />
      </div>
      <h1 id="screen-title" tabIndex={-1}>
        {t('fg.cu.title')}
      </h1>
      <p class="cu-head__sub">{t('fg.cu.subtitle')}</p>
    </header>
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
                      <span class="link-card__icon">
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

function ProgrammeList({
  items,
  headingId,
  heading,
}: {
  readonly items: readonly ProgrammeItem[];
  readonly headingId: string;
  readonly heading: MessageKey;
}) {
  const days = groupByDay(items);
  return (
    <section class="section" aria-labelledby={headingId}>
      <h2 id={headingId} class="section__title">
        <Bi k={heading} />
      </h2>
      {days.length === 0 ? (
        <p class="note">{t('events.none')}</p>
      ) : (
        days.map((day) => (
          <div key={day.date} class="fg-day">
            <h3 class="fg-day__title">{formatDate(startOf(day.items[0] as ProgrammeItem))}</h3>
            <ul class="card-list">
              {day.items.map((item) => (
                <li key={item.id} class="card fg-programme">
                  <time class="fg-programme__time" dateTime={`${item.date}T${item.time}+05:30`}>
                    {formatClock(startOf(item))}
                  </time>
                  <span>
                    <b class="card__title">{item.title}</b>
                    <small class="card__meta">{item.venue}</small>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}

type Section = 'events' | 'rituals' | 'places';

const SECTIONS: readonly (readonly [Section, IconName, MessageKey])[] = [
  ['events', 'calendar', 'updates.tab.events'],
  ['rituals', 'lotus', 'updates.tab.rituals'],
  ['places', 'temple', 'fg.cu.mustVisit'],
];

/** One of three choices, drawn like the Train / Bus / Flight choice on Travel. */
function Sections({
  section,
  onSelect,
}: {
  readonly section: Section;
  readonly onSelect: (value: Section) => void;
}) {
  return (
    <div class="fg-modes" role="group" aria-label={t('updates.tab.legend')}>
      {SECTIONS.map(([id, icon, label]) => (
        <button
          key={id}
          type="button"
          class="fg-mode"
          aria-pressed={section === id}
          onClick={() => {
            onSelect(id);
          }}
        >
          <span>
            <Icon name={icon} size={26} />
            {t(label)}
          </span>
        </button>
      ))}
    </div>
  );
}

function DailyHarathi() {
  const lang = locale.value;
  return (
    <section class="section" aria-labelledby="rituals-title">
      <h2 id="rituals-title" class="section__title">
        <Bi k="fg.cu.ritualTimings" />
      </h2>
      <p class="note" lang={lang}>
        {DAILY_HARATHI.text[lang]}{' '}
        <a href={DAILY_HARATHI.url} target="_blank" rel="noopener noreferrer">
          {t('state.source', { source: DAILY_HARATHI.source })}
        </a>
      </p>
    </section>
  );
}

/**
 * Events, rituals and must-visit places, one choice at a time (owner request 2026-12-10). Events:
 * the schedule, upcoming events, official videos and news. Rituals: timings, today's Panchangam,
 * ritual cards and verified pandits. Must visit places: tourism specials, landmarks and culture.
 */
export default function UpdatesScreen() {
  const live = useLiveNews();
  const section = useSignal<Section>('events');
  return (
    <div class="cu">
      <Header />
      <Sections
        section={section.value}
        onSelect={(value) => {
          section.value = value;
        }}
      />
      <ResourceView
        resource={updatesResource}
        render={(items) => {
          const headlines = headlinesFor(live, items, 'news');
          if (section.value === 'rituals') {
            return (
              <>
                <DailyHarathi />
                <PanchangStrip />
                <Cards
                  items={filterUpdates(items, 'rituals')}
                  icon="sec-rituals"
                  title="fg.cu.rituals"
                  arts={['ritual-1']}
                  columns={false}
                />
                <Pandits />
              </>
            );
          }
          if (section.value === 'places') {
            return (
              <>
                <TourismSpots />
                <Landmarks />
                <Culture />
              </>
            );
          }
          return (
            <>
              <ProgrammeList
                items={ofKind(PROGRAMME, 'event')}
                headingId="events-title"
                heading="fg.cu.eventSchedule"
              />
              <Cards
                items={filterUpdates(items, 'events')}
                icon="sec-events"
                title="fg.cu.events"
                arts={['event-1', 'event-2']}
                columns={false}
              />
              <OfficialVideos />
              <Headlines items={headlines} />
            </>
          );
        }}
      />
    </div>
  );
}
