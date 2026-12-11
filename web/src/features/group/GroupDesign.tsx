import { FLAGS } from '../../shared/flags/flags';
import { useSignal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { hrefFor } from '../../app/router';
import { ExploreGroups } from './ExploreGroups';
import { t, type MessageKey } from '../../shared/i18n/i18n';
import { chooseCover, groupCover } from '../../shared/prefs/cover';
import { COVERS, type Cover } from '../../shared/prefs/preferences';
import { Fold } from '../../shared/ui/Fold';
import { Icon, type IconName } from '../../shared/ui/Icon';
import { TopBar } from '../../shared/ui/Layout';

export interface ListedGroup {
  readonly name: string;
  readonly members: number;
  readonly status: string;
  /** Optional chips under the row: the town, then the kind of group. */
  readonly tags?: readonly string[];
}

/** The app's own cover pictures for the group screen: file, size and name for each choice. */
const COVER_ART: Readonly<
  Record<
    Cover,
    {
      readonly src: string;
      readonly width: number;
      readonly height: number;
      readonly label: MessageKey;
    }
  >
> = {
  sunset: { src: '/design/group-cover.webp', width: 741, height: 199, label: 'fg.cover.sunset' },
  river: { src: '/design/footer-river.webp', width: 1352, height: 280, label: 'fg.cover.river' },
  bridge: { src: '/design/foot-bridge.webp', width: 1343, height: 314, label: 'fg.cover.bridge' },
  temple: { src: '/design/foot-help.webp', width: 1343, height: 416, label: 'fg.cover.temple' },
};

/** Opens a folded part of the group screen and brings it into view. */
function show(id: string): void {
  const panel = document.getElementById(id);
  if (panel === null) return;
  panel.setAttribute('open', '');
  panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/** The three steps under "How Groups Work": icon, tone, and text keys. */
const HOW_STEPS: readonly {
  readonly art: string;
  readonly title: MessageKey;
  readonly body: MessageKey;
}[] = [
  { art: 'tile-invite', title: 'fg.tile.invite.title', body: 'fg.tile.invite.body' },
  { art: 'tile-live', title: 'fg.tile.live.title', body: 'fg.tile.live.body' },
  { art: 'tile-chat', title: 'fg.tile.chat.title', body: 'fg.tile.chat.body' },
];

/** Three friendly figures for the Create a Group card. Decorative. */
function GroupFigures() {
  return (
    <svg class="fg-figures" viewBox="0 0 96 64" aria-hidden="true" focusable="false">
      <path d="M2 64c0-12 7-20 16-20s16 8 16 20z" fill="#c4560f" />
      <path d="M62 64c0-12 7-20 16-20s16 8 16 20z" fill="#b8620f" />
      <path d="M22 64c0-16 10-26 26-26s26 10 26 26z" fill="#e39a12" />
      <circle cx="48" cy="20" r="11" fill="#1f5b35" />
      <circle cx="48" cy="23" r="7.5" fill="#fbe6c4" />
      <circle cx="18" cy="34" r="8" fill="#1f5b35" />
      <circle cx="18" cy="36" r="5.5" fill="#fbe6c4" />
      <circle cx="78" cy="34" r="8" fill="#1f5b35" />
      <circle cx="78" cy="36" r="5.5" fill="#fbe6c4" />
    </svg>
  );
}

/** My Groups, as drawn in the design: hero, tabs, the list, Create a Group and how it works. */
export function GroupList({
  groups,
  onOpen,
  rowDetail,
  children,
}: {
  readonly groups: readonly ListedGroup[];
  readonly onOpen: () => void;
  /** Shown right under the group row, so members are seen without opening another screen. */
  readonly rowDetail?: ComponentChildren;
  /** Create and join forms, shown after Create Group (or at once when there is no group). */
  readonly children?: ComponentChildren;
}) {
  const explore = useSignal(false);
  // Create and join sit under the label on this screen, so "start" only leaves Explore.
  const start = (): void => {
    explore.value = false;
  };
  return (
    <div class="fg-gl">
      <TopBar title={t('fg.groups.title')} />
      <div class={explore.value ? 'fg-gl-hero fg-gl-hero--side' : 'fg-gl-hero'}>
        <Icon name="group" size={40} />
        <div>
          <p class="fg-gl-hero__title" aria-hidden="true">
            {t(explore.value ? 'fg.groups.exploreTab' : 'fg.groups.title')}
          </p>
          <p class="fg-gl-hero__tag">
            {t(explore.value ? 'fg.explore.tagline' : 'fg.groups.tagline')}
          </p>
        </div>
        {explore.value ? (
          <img src="/design/foot-bridge.webp" alt="" aria-hidden="true" width={420} height={98} />
        ) : null}
      </div>
      {explore.value ? null : (
        <img
          class="fg-gl-banner"
          src="/design/foot-bridge.webp"
          alt=""
          aria-hidden="true"
          width={1343}
          height={314}
        />
      )}
      <div class="fg-seg">
        <button
          type="button"
          aria-pressed={!explore.value}
          onClick={() => {
            explore.value = false;
          }}
        >
          <Icon name="group" size={20} />
          {t('fg.groups.mineTab', { n: groups.length })}
        </button>
        <button
          type="button"
          aria-pressed={explore.value}
          onClick={() => {
            explore.value = true;
          }}
        >
          <Icon name="navigate" size={20} />
          {t('fg.groups.exploreTab')}
        </button>
      </div>
      {explore.value ? (
        <ExploreGroups canJoin={groups.length === 0} onCreate={start} />
      ) : (
        groups.map((group, index) => (
          <>
            <button key={group.name} type="button" class="fg-group-row" onClick={onOpen}>
              <img
                src={`/design/group-${String((index % 3) + 1)}.webp`}
                width={64}
                height={64}
                alt=""
                aria-hidden="true"
              />
              <span>
                <b>{group.name}</b>
                <small>
                  <Icon name="group" size={16} />
                  {t('fg.groups.members', { n: group.members })}
                  <i class="fg-dot" aria-hidden="true" />
                  {group.status}
                </small>
                {group.tags === undefined ? null : (
                  <span class="fg-tags">
                    {group.tags.map((tag, i) => (
                      <em key={tag}>
                        <Icon name={i === 0 ? 'pin' : 'group'} size={14} />
                        {tag}
                      </em>
                    ))}
                  </span>
                )}
              </span>
              <Icon name="next" size={18} />
            </button>
            {rowDetail}
          </>
        ))
      )}
      {groups.length > 0 ? null : (
        <section class="fg-create-all" aria-labelledby="fg-create-title">
          <div class="fg-create">
            <GroupFigures />
            <div class="fg-create__text">
              <h2 id="fg-create-title">{t('fg.groups.createTitle')}</h2>
              <p>{t('fg.groups.createBody')}</p>
            </div>
          </div>
          {children}
        </section>
      )}
      <section class="fg-how" aria-label={t('fg.how.title')}>
        <ol class="fg-how__steps">
          {HOW_STEPS.filter((step) => FLAGS.geolocation || step.art !== 'tile-live').map((step) => (
            <li key={step.art} class="fg-how__step">
              <img
                class="fg-how__art"
                src={`/design/${step.art}.svg`}
                width={120}
                height={90}
                alt=""
                aria-hidden="true"
              />
              <h3>{t(step.title)}</h3>
              <p>{t(step.body)}</p>
            </li>
          ))}
        </ol>
      </section>
      {FLAGS.geolocation ? (
        <p class="fg-privacy">
          <span class="fg-privacy__icon" aria-hidden="true">
            <Icon name="shield" size={26} />
          </span>
          <span>
            <b>{t('fg.how.privacyTitle')}</b>
            {t('fg.groups.privacy')}
          </span>
        </p>
      ) : null}
    </div>
  );
}

/** Group Detail, as drawn in the design. The member list and controls follow as children. */
export function GroupDetail({
  name,
  members,
  sharing,
  onBack,
  notice,
  open = false,
  onMessage,
  children,
}: {
  readonly name: string;
  readonly members: number;
  readonly sharing: number;
  readonly onBack: () => void;
  /** Stays in view above the folded controls. */
  readonly notice?: ComponentChildren;
  /** Shows the controls at once, for example while location is being shared. */
  readonly open?: boolean;
  /** Given when group messages are on (ADR 0023): the first tile sends one. */
  readonly onMessage?: () => void;
  readonly children: ComponentChildren;
}) {
  const soon = useSignal(false);
  const picking = useSignal(false);
  const cover = COVER_ART[groupCover.value];
  const tiles: readonly { icon: IconName; label: string; run: () => void }[] = [
    {
      icon: 'chat',
      label: t(onMessage === undefined ? 'fg.group.chat' : 'group.msg.send'),
      run:
        onMessage ??
        (() => {
          soon.value = true;
        }),
    },
    {
      icon: 'pin',
      label: t('fg.group.liveLocation'),
      run: () => {
        show('group-manage');
      },
    },
    {
      icon: 'calendar',
      label: t('fg.group.meetup'),
      run: () => {
        soon.value = true;
      },
    },
    {
      icon: 'info',
      label: t('fg.group.info'),
      run: () => {
        show('group-manage');
      },
    },
  ];
  return (
    <>
      <div class="fg-gd-top">
        <button type="button" class="fg-icon-button" aria-label={t('nav.back')} onClick={onBack}>
          <Icon name="back" size={22} />
        </button>
        <button
          type="button"
          class="fg-icon-button"
          aria-label={t('fg.group.more')}
          onClick={() => {
            show('group-manage');
          }}
        >
          <Icon name="dots" size={22} />
        </button>
      </div>
      <div class="fg-cover">
        <img
          class={`fg-cover__img fg-cover__img--${groupCover.value}`}
          src={cover.src}
          width={cover.width}
          height={cover.height}
          alt=""
          aria-hidden="true"
        />
        <button
          type="button"
          class="fg-cover__change"
          aria-expanded={picking.value}
          aria-controls="fg-cover-picker"
          onClick={() => {
            picking.value = !picking.value;
          }}
        >
          <Icon name="camera" size={18} />
          {t('fg.group.changeCover')}
        </button>
      </div>
      {picking.value ? (
        <fieldset id="fg-cover-picker" class="fg-cover-picker">
          <legend>{t('fg.group.coverTitle')}</legend>
          {COVERS.map((id) => (
            <button
              key={id}
              type="button"
              class="fg-cover-picker__option"
              aria-pressed={groupCover.value === id}
              onClick={() => {
                chooseCover(id);
                picking.value = false;
              }}
            >
              <img
                src={COVER_ART[id].src}
                width={COVER_ART[id].width}
                height={COVER_ART[id].height}
                alt=""
                aria-hidden="true"
                loading="lazy"
              />
              <span>{t(COVER_ART[id].label)}</span>
            </button>
          ))}
        </fieldset>
      ) : null}
      <div class="fg-detail">
        <h1 id="screen-title" tabIndex={-1}>
          {name}
        </h1>
        <p class="fg-detail__count">
          <Icon name="group" size={18} />
          {t('fg.groups.members', { n: members })}
        </p>
        <div class="fg-actions">
          {tiles
            .filter((tile) => FLAGS.geolocation || tile.icon !== 'pin')
            .map((tile, index) => (
              <button
                key={tile.icon}
                type="button"
                class={index === 0 ? 'fg-card is-primary' : 'fg-card'}
                onClick={tile.run}
              >
                <Icon name={tile.icon} size={26} />
                {tile.label}
              </button>
            ))}
        </div>
        {soon.value ? (
          <p class="note" role="status">
            {t('fg.soon')}
          </p>
        ) : null}
        {FLAGS.geolocation ? (
          <a class="fg-card fg-line-card" href={hrefFor('map')}>
            <span class="fg-chip-icon fg-chip-icon--round fg-chip-icon--green">
              <Icon name="pin" size={20} />
            </span>
            <span class="fg-line-card__text">
              <b>{t('fg.group.locationTitle')}</b>
              <small>{t('fg.group.sharing', { n: sharing })}</small>
            </span>
            <Icon name="next" size={18} />
          </a>
        ) : null}
        <div class="fg-card fg-line-card">
          <span class="fg-chip-icon">
            <Icon name="calendar" size={20} />
          </span>
          <span class="fg-line-card__text">
            <b>{t('fg.group.upcoming')}</b>
            <small>{t('fg.group.noMeetup')}</small>
          </span>
        </div>
        {FLAGS.geolocation ? (
          <button
            type="button"
            class="fg-button"
            onClick={() => {
              show('group-manage');
            }}
          >
            <Icon name="pin" size={20} />
            {t('fg.group.shareMine')}
          </button>
        ) : null}
        {notice}
        <Fold id="group-manage" icon="group" label={t('fg.fold.group')} open={open}>
          {children}
        </Fold>
      </div>
    </>
  );
}
