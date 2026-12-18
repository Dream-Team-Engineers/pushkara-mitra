import { useSignal } from '@preact/signals';
import type { ComponentType } from 'preact';
import { useEffect } from 'preact/hooks';
import { hrefFor } from '../../app/router';
import { user } from '../../shared/auth/google';
import { tilesAvailable } from '../../shared/data/mapArchive';
import { FLAGS, GROUP_MESSAGES } from '../../shared/flags/flags';
import {
  allowBack,
  cleanGroupName,
  connectLive,
  createGroup,
  renameGroup,
  replaceJoinCode,
  decideJoinRequest,
  disconnectLive,
  GROUP_NAME_MAX,
  joinGroup,
  joinRequests,
  leaveGroup,
  liveEnded,
  liveMembers,
  liveStatus,
  loadGroup,
  mergeMembers,
  refreshJoinRequests,
  refreshRemoved,
  refreshRoster,
  removedPeople,
  removeMember,
  roster,
  stopSharing,
  transferOwner,
  type GroupLoad,
  type JoinOutcome,
} from '../../shared/group/groupClient';
import { formatNumber, t } from '../../shared/i18n/i18n';
import { stopDeviceLocation } from '../../shared/location/deviceLocation';
import { Icon } from '../../shared/ui/Icon';
import { TopBar } from '../../shared/ui/Layout';
import { GroupDetail, GroupList } from './GroupDesign';
import { GroupWithMessages } from './Messages';
import { FlipList } from '../../shared/ui/motion/FlipList';
import { theme } from '../../shared/ui/theme';
import type { LiveMapProps } from '../map/LiveMap';
import { flavorFor } from '../map/mapStyle';
import { GroupHero, GroupStoryGrid } from './GroupHero';
import { mapPeople, MemberAvatar, memberLabel, memberLine, ordered, ShareControl } from './members';

/**
 * My Group, real version (flag `myGroup`, staging build only; ADR 0017). Groups and join codes come
 * from /api/v1/groups; members and positions come from the group's live room while this screen is
 * open, and are kept in memory only. Sharing starts off each time and needs the person's tap and,
 * once per page load, their agreement, which is recorded as a consent.
 *
 * Layout (owner request 2026-11-23): a compact group card first (name, the person's role, member
 * count, join code with Copy), then the members, then sharing; explanations sit in one fold.
 */
type Load = GroupLoad | { readonly status: 'loading' } | { readonly status: 'error' };

const MAX_MEMBERS = 10;

/** The invitation text: group name, code and how to use it, in the person's language. */
function shareText(name: string, code: string): string {
  const url = `${window.location.origin}/${hrefFor('group')}`;
  return t('group.live.shareText', { name, code, url });
}

/**
 * Opens the phone's own share sheet (WhatsApp, SMS, Telegram, email, ...). Returns false when the
 * browser has no share sheet, so the screen copies the invitation instead.
 */
async function openShareSheet(title: string, text: string): Promise<boolean> {
  if (typeof navigator.share !== 'function') return false;
  try {
    await navigator.share({ title, text });
  } catch {
    // The person closed the sheet: nothing to do.
  }
  return true;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export default function LiveGroup() {
  const load = useSignal<Load>({ status: 'loading' });
  const code = useSignal('');
  const groupName = useSignal('');
  const nameInvalid = useSignal(false);
  const nameTaken = useSignal(false);
  const editing = useSignal(false);
  const newName = useSignal('');
  const renameProblem = useSignal<'invalid' | 'taken' | null>(null);
  const copied = useSignal<'code' | 'invite' | 'failed' | null>(null);
  const joinResult = useSignal<JoinOutcome | null>(null);
  const busy = useSignal(false);
  const actionFailed = useSignal(false);
  const confirmLeave = useSignal(false);
  const confirmRemove = useSignal<string | null>(null);
  const confirmTransfer = useSignal<string | null>(null);
  const wasRemoved = useSignal(false);
  const opened = useSignal(true);
  const liveMap = useSignal<ComponentType<LiveMapProps> | null>(null);

  const refresh = async (): Promise<Load> => {
    try {
      load.value = await loadGroup();
    } catch {
      load.value = { status: 'error' };
    }
    return load.value;
  };

  const signedIn = user.value !== null;
  // A different Google account on this phone gets its own group view, never the previous one's.
  const who = user.value?.email ?? '';
  useEffect(() => {
    load.value = { status: 'loading' };
    void refresh();
  }, [signedIn, who]);

  const current = load.value;
  const groupId = current.status === 'in' ? current.group.id : null;
  useEffect(() => {
    if (groupId === null) return undefined;
    connectLive(groupId);
    return () => {
      disconnectLive();
      stopDeviceLocation();
    };
  }, [groupId]);

  // The owner removed this person: the room closed the connection; show the screen without a group.
  const ended = liveEnded.value;
  useEffect(() => {
    if (ended !== 'removed') return;
    wasRemoved.value = true;
    void refresh();
  }, [ended]);

  // Ownership passed to this person while the screen was open: load the owner's view.
  const promoted =
    current.status === 'in' &&
    current.group.role !== 'owner' &&
    liveMembers.value.some((member) => member.you && member.role === 'owner');
  useEffect(() => {
    if (!promoted || groupId === null) return;
    void refresh();
    void refreshRoster(groupId);
  }, [promoted]);

  // The owner sees who was removed (and can allow them back); anyone who is not the owner, or has no
  // group, keeps no such list in memory.
  const leaderNow = current.status === 'in' && current.group.role === 'owner';
  useEffect(() => {
    if (!leaderNow || groupId === null) {
      removedPeople.value = [];
      joinRequests.value = [];
      return;
    }
    void refreshRemoved(groupId);
    void refreshJoinRequests(groupId);
  }, [leaderNow, groupId]);

  // The small map loads only once somebody is sharing and the regional map is on this site.
  const anyoneSharing = liveMembers.value.some((member) => member.pos !== null);
  useEffect(() => {
    if (!anyoneSharing || liveMap.value !== null) return undefined;
    const mounted = { current: true };
    const isMounted = (): boolean => mounted.current;
    void tilesAvailable().then(async (available) => {
      if (!available || !isMounted()) return;
      try {
        const module = await import('../map/LiveMap');
        if (isMounted()) liveMap.value = module.LiveMap;
      } catch {
        // The member list with distances is the fallback; the map is an enhancement.
      }
    });
    return () => {
      mounted.current = false;
    };
  }, [anyoneSharing]);

  const run = async (action: () => Promise<boolean>) => {
    busy.value = true;
    actionFailed.value = false;
    try {
      actionFailed.value = !(await action());
    } catch {
      actionFailed.value = true;
    } finally {
      busy.value = false;
    }
  };

  const header = <TopBar title={t('fg.groups.title')} />;

  if (current.status === 'loading') {
    return (
      <>
        {header}
        <p class="note">{t('group.live.loading')}</p>
      </>
    );
  }
  if (current.status === 'signin' || !signedIn) {
    return (
      <>
        {header}
        <GroupHero />
        <div class="group-compact">
          <section class="group-panel" aria-label={t('group.live.signin')}>
            <p class="note">{t('group.live.signin')}</p>
            <a class="button" href={hrefFor('profile')}>
              <Icon name="group" size={18} />
              <span>{t('group.live.create')}</span>
            </a>
            <a class="button button--secondary" href={hrefFor('profile')}>
              <Icon name="person" size={18} />
              <span>{t('group.live.join')}</span>
            </a>
          </section>
        </div>
        <GroupStoryGrid />
      </>
    );
  }
  if (current.status === 'unavailable' || current.status === 'error') {
    return (
      <>
        {header}
        <GroupHero compact />
        <div class="group-compact">
          <p class="notice">
            {t(current.status === 'error' ? 'group.live.error' : 'group.live.unavailable')}
          </p>
        </div>
        <GroupStoryGrid />
      </>
    );
  }

  if (current.status === 'none') {
    return (
      <>
        {wasRemoved.value ? (
          <p class="notice" role="status">
            {t('group.live.removed')}
          </p>
        ) : null}
        <GroupList groups={[]} onOpen={() => undefined}>
          <div class="group-compact">
            <p class="note">{t('group.none')}</p>

            <section class="group-panel" aria-labelledby="create-title">
              <h2 id="create-title" class="group-panel__name">
                {t('group.live.create')}
              </h2>
              <label class="group-field" for="group-name">
                <span>{t('group.live.nameLabel')}</span>
                <input
                  id="group-name"
                  type="text"
                  autocomplete="off"
                  maxLength={GROUP_NAME_MAX}
                  aria-describedby="group-name-hint"
                  aria-invalid={nameInvalid.value}
                  value={groupName.value}
                  onInput={(event) => {
                    groupName.value = event.currentTarget.value;
                    nameInvalid.value = cleanGroupName(groupName.value) === null;
                    nameTaken.value = false;
                  }}
                />
              </label>
              <p
                id="group-name-hint"
                class="group-panel__hint"
                role={nameInvalid.value || nameTaken.value ? 'alert' : undefined}
              >
                {t(
                  nameTaken.value
                    ? 'group.live.nameTaken'
                    : nameInvalid.value
                      ? 'group.live.badName'
                      : 'group.live.nameHint',
                )}
              </p>
              <button
                type="button"
                class="button button--compact"
                disabled={busy.value || nameInvalid.value || cleanGroupName(groupName.value) === ''}
                onClick={() =>
                  void run(async () => {
                    const created = await createGroup(groupName.value);
                    if (created === 'taken') {
                      nameTaken.value = true;
                      return true;
                    }
                    if (created === null) return false;
                    groupName.value = '';
                    await refresh();
                    return true;
                  })
                }
              >
                {t('group.live.create')}
              </button>
            </section>

            <section class="group-panel" aria-labelledby="join-title">
              <h2 id="join-title" class="group-panel__name">
                {t('group.live.join')}
              </h2>
              <label class="group-field" for="group-code">
                <span>{t('group.live.codeLabel')}</span>
                <input
                  id="group-code"
                  type="text"
                  autocomplete="off"
                  autocapitalize="characters"
                  maxLength={12}
                  value={code.value}
                  onInput={(event) => {
                    code.value = event.currentTarget.value;
                    joinResult.value = null;
                  }}
                />
              </label>
              <button
                type="button"
                class="button button--secondary button--compact"
                disabled={busy.value}
                onClick={() =>
                  void run(async () => {
                    const entered = code.value.toUpperCase().replaceAll(/[\s-]/g, '');
                    const result = await joinGroup(entered);
                    joinResult.value = result;
                    if (result === 'joined') {
                      await refresh();
                      code.value = '';
                    }
                    return result !== 'error';
                  })
                }
              >
                {t('group.live.join')}
              </button>
              {joinResult.value === 'invalid' ||
              joinResult.value === 'already' ||
              joinResult.value === 'full' ||
              joinResult.value === 'removed' ? (
                <p class="group-panel__hint group-panel__hint--alert" role="alert">
                  {t(
                    joinResult.value === 'invalid'
                      ? 'group.live.badCode'
                      : joinResult.value === 'full'
                        ? 'group.live.full'
                        : joinResult.value === 'removed'
                          ? 'group.live.joinRemoved'
                          : 'group.already',
                  )}
                </p>
              ) : null}
            </section>

            {actionFailed.value ? (
              <p class="notice" role="alert">
                {t('group.live.error')}
              </p>
            ) : null}
            <p class="note">{t('group.live.privacy')}</p>
          </div>
        </GroupList>
      </>
    );
  }

  const group = current.group;
  const isLeader = group.role === 'owner';
  const members = ordered(mergeMembers(roster.value, liveMembers.value));
  const onlineCount = members.filter((member) => member.online).length;
  const me = members.find((member) => member.you);
  const people = mapPeople(members);
  const GroupMap = liveMap.value;
  const shownCode = group.joinCode;
  const groupTitle = group.name ?? t('group.live.unnamed');

  const sharingCount = members.filter((member) => member.pos !== null).length;

  // Hidden for now (owner request): the "My Groups / Explore groups" list screen. #/group opens the group itself.
  // if (!opened.value) {
  //   return (
  //     <GroupList
  //       groups={[{ name: groupTitle, members: group.memberCount, status: t('fg.groups.active') }]}
  //       onOpen={() => {
  //         opened.value = true;
  //       }}
  //       rowDetail={
  //         <ul class="member-list member-list--inline" aria-label={t('group.live.membersTitle')}>
  //           {members.map((member) => (
  //             <li
  //               key={member.id}
  //               class={member.online ? 'member-row' : 'member-row member-row--offline'}
  //             >
  //               <MemberAvatar member={member} />
  //               <div class="member-row__body">
  //                 <p class="member-row__name">
  //                   {memberLabel(member)}
  //                   {member.role === 'owner' ? (
  //                     <span class="role-badge role-badge--leader">
  //                       {t('group.live.roleLeader')}
  //                     </span>
  //                   ) : null}
  //                 </p>
  //                 <p class="member-row__meta">{memberLine(member, me)}</p>
  //               </div>
  //             </li>
  //           ))}
  //         </ul>
  //       }
  //     />
  //   );
  // }

  // The same screen, with or without the group messages around it (staging build only).
  const Detail = GROUP_MESSAGES ? GroupWithMessages : GroupDetail;
  return (
    <Detail
      groupId={group.id}
      name={groupTitle}
      members={group.memberCount}
      sharing={sharingCount}
      onBack={() => {
        opened.value = false;
      }}
      open
    >
      <div class="group-compact">
        <section class="group-panel" aria-labelledby="group-title">
          <div class="group-panel__row">
            {editing.value ? (
              <div class="group-rename">
                <label class="visually-hidden" for="group-rename">
                  {t('group.live.nameLabel')}
                </label>
                <input
                  id="group-rename"
                  type="text"
                  autocomplete="off"
                  maxLength={GROUP_NAME_MAX}
                  value={newName.value}
                  aria-invalid={renameProblem.value !== null}
                  onInput={(event) => {
                    newName.value = event.currentTarget.value;
                    renameProblem.value = null;
                  }}
                />
                <button
                  type="button"
                  class="icon-button icon-button--go"
                  aria-label={t('group.live.nameSave')}
                  disabled={busy.value || cleanGroupName(newName.value) === ''}
                  onClick={() =>
                    void run(async () => {
                      const result = await renameGroup(group.id, newName.value);
                      if (result === 'ok') {
                        editing.value = false;
                        await refresh();
                        return true;
                      }
                      renameProblem.value = result === 'taken' ? 'taken' : 'invalid';
                      return result !== 'error';
                    })
                  }
                >
                  <Icon name="check" size={16} />
                </button>
                <button
                  type="button"
                  class="icon-button"
                  aria-label={t('group.live.nameCancel')}
                  onClick={() => {
                    editing.value = false;
                    renameProblem.value = null;
                  }}
                >
                  <Icon name="close" size={16} />
                </button>
              </div>
            ) : (
              <div class="group-title-row">
                <h2 id="group-title" class="group-panel__name">
                  {groupTitle}
                </h2>
                {isLeader ? (
                  <button
                    type="button"
                    class="icon-button"
                    aria-label={t('group.live.nameEdit')}
                    onClick={() => {
                      newName.value = group.name ?? '';
                      renameProblem.value = null;
                      editing.value = true;
                    }}
                  >
                    <Icon name="edit" size={14} />
                  </button>
                ) : null}
              </div>
            )}
            <span class={isLeader ? 'role-badge role-badge--leader' : 'role-badge'}>
              {t(isLeader ? 'group.live.roleLeader' : 'group.live.roleMember')}
            </span>
          </div>
          {renameProblem.value === null ? null : (
            <p class="group-panel__hint group-panel__hint--alert" role="alert">
              {t(renameProblem.value === 'taken' ? 'group.live.nameTaken' : 'group.live.badName')}
            </p>
          )}
          <p class="group-panel__meta">
            {t('group.live.count', {
              count: formatNumber(group.memberCount),
              max: formatNumber(MAX_MEMBERS),
            })}
            {' · '}
            {t('group.live.online', { n: formatNumber(onlineCount) })}
          </p>

          {shownCode === null ? null : (
            <div class="code-ticket">
              <span class="code-ticket__label">{t('group.live.codeLabel')}</span>
              <span class="code-ticket__value" aria-label={shownCode.split('').join(' ')}>
                {shownCode}
              </span>
              <span class="code-ticket__actions">
                <button
                  type="button"
                  class="pill-button"
                  onClick={() =>
                    void copyText(shownCode).then((ok) => {
                      copied.value = ok ? 'code' : 'failed';
                      setTimeout(() => {
                        copied.value = null;
                      }, 2500);
                    })
                  }
                >
                  <Icon name={copied.value === 'code' ? 'check' : 'copy'} size={16} />
                  {t(copied.value === 'code' ? 'group.live.copied' : 'group.live.copy')}
                </button>
                <button
                  type="button"
                  class="pill-button pill-button--primary"
                  onClick={() => {
                    const text = shareText(groupTitle, shownCode);
                    void openShareSheet(groupTitle, text).then(async (opened) => {
                      if (opened) return;
                      // No share sheet in this browser: copy the whole invitation instead.
                      copied.value = (await copyText(text)) ? 'invite' : 'failed';
                      setTimeout(() => {
                        copied.value = null;
                      }, 2500);
                    });
                  }}
                >
                  <Icon name="share" size={16} />
                  {t('group.live.share')}
                </button>
              </span>
            </div>
          )}
          <p class="group-panel__hint" role="status">
            {copied.value === 'failed'
              ? t('group.live.copyFailed')
              : copied.value === 'invite'
                ? t('group.live.inviteCopied')
                : shownCode === null
                  ? ''
                  : t('group.live.codeNote')}
          </p>
          {isLeader && shownCode !== null ? (
            <button
              type="button"
              class="pill-button"
              disabled={busy.value}
              onClick={() =>
                void run(async () => {
                  const replaced = await replaceJoinCode(group.id);
                  if (replaced) await refresh();
                  return replaced;
                })
              }
            >
              {t('group.live.newCode')}
            </button>
          ) : null}
        </section>

        <section class="group-section" aria-labelledby="members-title">
          <div class="group-panel__row">
            <h2 id="members-title" class="group-section__title">
              {t('group.live.membersTitle')}
            </h2>
            {liveStatus.value === 'unavailable' ? null : (
              <span class="group-panel__meta" role="status">
                {t(`group.live.status.${liveStatus.value}`)}
              </span>
            )}
          </div>
          <FlipList class="member-list" orderKey={members.map((m) => m.id).join(',')}>
            {members.map((member) => (
              <li
                key={member.id}
                data-flip-id={member.id}
                class={[
                  'member-row',
                  member.role === 'owner' ? 'member-row--owner' : '',
                  member.online ? '' : 'member-row--offline',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <MemberAvatar member={member} />
                <div class="member-row__body">
                  <p class="member-row__name">
                    {memberLabel(member)}
                    {member.role === 'owner' ? (
                      <span class="role-badge role-badge--leader">
                        {t('group.live.roleLeader')}
                      </span>
                    ) : null}
                  </p>
                  <p class="member-row__meta">{memberLine(member, me)}</p>
                  {isLeader && !member.you ? (
                    <div class="member-row__actions">
                      {confirmTransfer.value === member.id ? (
                        <>
                          <button
                            type="button"
                            class="button button--primary button--compact"
                            disabled={busy.value}
                            onClick={() =>
                              void run(async () => {
                                const done = await transferOwner(group.id, member.id);
                                if (!done) return false;
                                confirmTransfer.value = null;
                                await refresh();
                                await refreshRoster(group.id);
                                return true;
                              })
                            }
                          >
                            {t('group.live.transferConfirm')}
                          </button>
                          <button
                            type="button"
                            class="button button--secondary button--compact"
                            onClick={() => {
                              confirmTransfer.value = null;
                            }}
                          >
                            {t('group.live.cancel')}
                          </button>
                        </>
                      ) : confirmRemove.value === member.id ? (
                        <>
                          <button
                            type="button"
                            class="button button--danger button--compact"
                            disabled={busy.value}
                            onClick={() =>
                              void run(async () => {
                                const removed = await removeMember(group.id, member.id);
                                if (!removed) return false;
                                confirmRemove.value = null;
                                await refresh();
                                await refreshRoster(group.id);
                                await refreshRemoved(group.id);
                                return true;
                              })
                            }
                          >
                            {t('group.live.removeConfirm')}
                          </button>
                          <button
                            type="button"
                            class="button button--secondary button--compact"
                            onClick={() => {
                              confirmRemove.value = null;
                            }}
                          >
                            {t('group.live.cancel')}
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            class="button button--secondary member-row__icon"
                            title={t('group.live.transfer')}
                            aria-label={t('group.live.transferNamed', {
                              name: memberLabel(member),
                            })}
                            onClick={() => {
                              confirmRemove.value = null;
                              confirmTransfer.value = member.id;
                            }}
                          >
                            <Icon name="star" size={16} />
                          </button>
                          <button
                            type="button"
                            class="button button--secondary member-row__icon"
                            title={t('group.live.remove')}
                            aria-label={t('group.live.removeNamed', { name: memberLabel(member) })}
                            onClick={() => {
                              confirmTransfer.value = null;
                              confirmRemove.value = member.id;
                            }}
                          >
                            <Icon name="trash" size={16} />
                          </button>
                        </>
                      )}
                    </div>
                  ) : null}
                </div>
              </li>
            ))}
          </FlipList>
          {GroupMap !== null && people.length > 0 ? (
            <div class="group-map">
              <GroupMap
                flavor={flavorFor(theme.value)}
                position={null}
                onOutside={() => undefined}
                people={people}
              />
            </div>
          ) : null}
        </section>

        {isLeader && joinRequests.value.length > 0 ? (
          <section class="group-section" aria-labelledby="requests-title">
            <h2 id="requests-title" class="group-section__title">
              {t('group.live.requestsTitle')}
            </h2>
            <ul class="member-list">
              {joinRequests.value.map((person) => (
                <li key={person.id} class="member-row">
                  <MemberAvatar
                    member={{
                      id: person.id,
                      name: person.name,
                      role: 'member',
                      you: false,
                      online: false,
                      pos: null,
                    }}
                  />
                  <div class="member-row__body">
                    <p class="member-row__name">{person.name || t('group.live.member')}</p>
                  </div>
                  <div class="member-row__actions">
                    {[true, false].map((approve) => (
                      <button
                        key={String(approve)}
                        type="button"
                        class={
                          approve
                            ? 'button button--primary button--compact'
                            : 'button button--secondary button--compact'
                        }
                        disabled={busy.value}
                        onClick={() =>
                          void run(async () => {
                            const done = await decideJoinRequest(group.id, person.id, approve);
                            await refreshJoinRequests(group.id);
                            if (approve) {
                              await refresh();
                              await refreshRoster(group.id);
                            }
                            return done;
                          })
                        }
                      >
                        {t(approve ? 'group.live.approve' : 'group.live.decline')}
                      </button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
            <p class="group-panel__hint">{t('group.live.requestsNote')}</p>
          </section>
        ) : null}

        {isLeader && removedPeople.value.length > 0 ? (
          <section class="group-section" aria-labelledby="removed-title">
            <h2 id="removed-title" class="group-section__title">
              {t('group.live.removedTitle')}
            </h2>
            <ul class="member-list">
              {removedPeople.value.map((person) => (
                <li key={person.id} class="member-row member-row--offline">
                  <MemberAvatar
                    member={{
                      id: person.id,
                      name: person.name,
                      role: 'member',
                      you: false,
                      online: false,
                      pos: null,
                    }}
                  />
                  <div class="member-row__body">
                    <p class="member-row__name">{person.name || t('group.live.member')}</p>
                  </div>
                  <div class="member-row__actions">
                    <button
                      type="button"
                      class="button button--secondary button--compact"
                      aria-label={t('group.live.allowNamed', {
                        name: person.name || t('group.live.member'),
                      })}
                      disabled={busy.value}
                      onClick={() =>
                        void run(async () => {
                          const done = await allowBack(group.id, person.id);
                          if (!done) return false;
                          await refreshRemoved(group.id);
                          return true;
                        })
                      }
                    >
                      {t('group.live.allow')}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            <p class="group-panel__hint">{t('group.live.allowNote')}</p>
          </section>
        ) : null}

        {FLAGS.geolocation ? (
          <section class="group-section" aria-labelledby="share-title">
            <h2 id="share-title" class="group-section__title">
              {t('group.share.title')}
            </h2>
            <ShareControl id="group-share" />
          </section>
        ) : null}

        {actionFailed.value ? (
          <p class="notice" role="alert">
            {t('group.live.error')}
          </p>
        ) : null}

        <details class="group-help">
          <summary>{t('group.live.help')}</summary>
          <p>{t('group.live.privacy')}</p>
          <p>{t('group.live.onlyOpen')}</p>
          {people.length > 0 ? <p>{t('group.live.mapNote')}</p> : null}
          {isLeader ? <p>{t('group.live.removeNote')}</p> : null}
          {isLeader ? <p>{t('group.live.transferNote')}</p> : null}
        </details>

        {confirmLeave.value && isLeader && group.memberCount > 1 ? (
          <p class="group-panel__hint" role="status">
            {t('group.live.leaveOwnerNote')}
          </p>
        ) : null}
        <div class="group-actions">
          {confirmLeave.value ? (
            <>
              <button
                type="button"
                class="button button--danger button--compact"
                disabled={busy.value}
                onClick={() =>
                  void run(async () => {
                    stopSharing();
                    const left = await leaveGroup(group.id);
                    if (!left) return false;
                    disconnectLive();
                    confirmLeave.value = false;
                    await refresh();
                    return true;
                  })
                }
              >
                {t('group.live.leaveConfirm')}
              </button>
              <button
                type="button"
                class="button button--secondary button--compact"
                onClick={() => {
                  confirmLeave.value = false;
                }}
              >
                {t('group.live.cancel')}
              </button>
            </>
          ) : (
            <button
              type="button"
              class="button button--danger button--compact"
              onClick={() => {
                confirmLeave.value = true;
              }}
            >
              {t('group.leave')}
            </button>
          )}
        </div>
      </div>
    </Detail>
  );
}
