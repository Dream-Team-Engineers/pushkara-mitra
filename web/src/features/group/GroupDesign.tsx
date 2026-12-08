import { useSignal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { hrefFor } from '../../app/router';
import { t } from '../../shared/i18n/i18n';
import { Fold } from '../../shared/ui/Fold';
import { Icon, type IconName } from '../../shared/ui/Icon';
import { TopBar } from '../../shared/ui/Layout';
import { GroupStoryGrid } from './GroupHero';

export interface ListedGroup {
  readonly name: string;
  readonly members: number;
  readonly status: string;
}

/** Opens a folded part of the group screen and brings it into view. */
function show(id: string): void {
  const panel = document.getElementById(id);
  if (panel === null) return;
  panel.setAttribute('open', '');
  panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/** My Groups, as drawn in the design: the list, then the Create a Group card. */
export function GroupList({
  groups,
  onOpen,
  children,
}: {
  readonly groups: readonly ListedGroup[];
  readonly onOpen: () => void;
  /** Create and join forms, shown after Create Group (or at once when there is no group). */
  readonly children?: ComponentChildren;
}) {
  const explore = useSignal(false);
  const creating = useSignal(false);
  const start = (): void => {
    explore.value = false;
    creating.value = true;
  };
  return (
    <>
      <TopBar title={t('fg.groups.title')}>
        <button
          type="button"
          class="fg-icon-button"
          aria-label={t('fg.groups.createTitle')}
          onClick={start}
        >
          <span class="fg-plus">
            <Icon name="plus" size={18} />
          </span>
        </button>
      </TopBar>
      <div class="fg-seg">
        <button
          type="button"
          aria-pressed={!explore.value}
          onClick={() => {
            explore.value = false;
          }}
        >
          {t('fg.groups.title')}
        </button>
        <button
          type="button"
          aria-pressed={explore.value}
          onClick={() => {
            explore.value = true;
          }}
        >
          {t('fg.groups.explore')}
        </button>
      </div>
      {explore.value ? (
        <p class="note">{t('fg.groups.exploreNone')}</p>
      ) : (
        groups.map((group, index) => (
          <button key={group.name} type="button" class="fg-group-row" onClick={onOpen}>
            <img
              src={`/design/group-${String((index % 3) + 1)}.webp`}
              width={56}
              height={56}
              alt=""
              aria-hidden="true"
            />
            <span>
              <b>{group.name}</b>
              <small>
                {t('fg.groups.members', { n: group.members })} · {group.status}
              </small>
            </span>
            <Icon name="next" size={18} />
          </button>
        ))
      )}
      {creating.value ? (
        children
      ) : (
        <div class="fg-create">
          <Icon name="group" size={44} />
          <h2>{t('fg.groups.createTitle')}</h2>
          <p>{t('fg.groups.createBody')}</p>
          <button type="button" class="fg-button" onClick={start}>
            {t('fg.groups.createButton')}
          </button>
        </div>
      )}
      <GroupStoryGrid />
    </>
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
  readonly children: ComponentChildren;
}) {
  const soon = useSignal(false);
  const tiles: readonly { icon: IconName; label: string; run: () => void }[] = [
    {
      icon: 'chat',
      label: t('fg.group.chat'),
      run: () => {
        soon.value = true;
      },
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
      <div class="fg-cover">
        <img src="/design/group-cover.webp" width={390} height={230} alt="" aria-hidden="true" />
        <button
          type="button"
          class="fg-icon-button fg-cover__back"
          aria-label={t('nav.back')}
          onClick={onBack}
        >
          <Icon name="back" size={22} />
        </button>
        <button
          type="button"
          class="fg-icon-button fg-cover__more"
          aria-label={t('fg.group.more')}
          onClick={() => {
            show('group-manage');
          }}
        >
          <Icon name="dots" size={22} />
        </button>
      </div>
      <div class="fg-detail">
        <h1 id="screen-title" tabIndex={-1}>
          {name}
        </h1>
        <p class="fg-detail__count">{t('fg.groups.members', { n: members })}</p>
        <div class="fg-actions">
          {tiles.map((tile) => (
            <button key={tile.icon} type="button" class="fg-card" onClick={tile.run}>
              <Icon name={tile.icon} size={22} />
              {tile.label}
            </button>
          ))}
        </div>
        {soon.value ? (
          <p class="note" role="status">
            {t('fg.soon')}
          </p>
        ) : null}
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
        <div class="fg-card fg-line-card">
          <span class="fg-chip-icon">
            <Icon name="calendar" size={20} />
          </span>
          <span class="fg-line-card__text">
            <b>{t('fg.group.upcoming')}</b>
            <small>{t('fg.group.noMeetup')}</small>
          </span>
        </div>
        <button
          type="button"
          class="fg-button"
          onClick={() => {
            show('group-manage');
          }}
        >
          {t('fg.group.shareMine')}
        </button>
        {notice}
        <Fold id="group-manage" icon="group" label={t('fg.fold.group')} open={open}>
          {children}
        </Fold>
      </div>
    </>
  );
}
