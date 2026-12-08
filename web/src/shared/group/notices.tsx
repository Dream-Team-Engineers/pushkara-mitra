import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { ghatsResource } from '../data/resources';
import { useResource } from '../data/useResource';
import { locale, t } from '../i18n/i18n';
import { loadNotices, type Notice } from './noticeClient';

const CHECK_EVERY_MS = 60_000;

export interface Notices {
  /** null until the first successful check. */
  readonly items: readonly Notice[] | null;
  /** The last check did not work, so "no messages" must not be claimed. */
  readonly failed: boolean;
  readonly reload: () => void;
}

/** Checks the group's messages when the screen opens and every minute while it stays open. */
export function useNotices(groupId: string | null): Notices {
  const items = useSignal<readonly Notice[] | null>(null);
  const failed = useSignal(false);
  const turn = useSignal(0);
  const now = turn.value;
  useEffect(() => {
    items.value = null;
    failed.value = false;
  }, [groupId]);
  useEffect(() => {
    if (groupId === null) return undefined;
    const mounted = { current: true };
    const isMounted = (): boolean => mounted.current;
    const check = (): void => {
      if (document.visibilityState === 'hidden') return;
      void loadNotices(groupId).then(
        (list) => {
          if (!isMounted()) return;
          items.value = list;
          failed.value = false;
        },
        () => {
          if (isMounted()) failed.value = true;
        },
      );
    };
    check();
    const timer = setInterval(check, CHECK_EVERY_MS);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('online', check);
    window.addEventListener('offline', check);
    return () => {
      mounted.current = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('online', check);
      window.removeEventListener('offline', check);
    };
  }, [groupId, now]);
  return {
    items: items.value,
    failed: failed.value,
    reload: () => {
      turn.value += 1;
    },
  };
}

/** Published ghats as id and name in the person's language. */
export function useGhatNames(): readonly { readonly id: string; readonly name: string }[] {
  const state = useResource(ghatsResource);
  const rows = state.status === 'ready' ? state.data : [];
  const lang = locale.value;
  return rows.map((ghat) => ({
    id: ghat.id,
    name: (lang === 'te' ? ghat.nameTe : lang === 'hi' ? ghat.nameHi : null) ?? ghat.name,
  }));
}

function when(at: string): string {
  return new Intl.DateTimeFormat(`${locale.value}-IN`, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(at));
}

/** The messages themselves, with the sender's first name, any ghat and the time. */
export function NoticeList({
  notices,
  group,
}: {
  readonly notices: Notices;
  readonly group: string;
}) {
  const ghats = useGhatNames();
  const items = notices.items;
  return (
    <div class="gm-list">
      {notices.failed ? (
        <p class="gm-note" role="status">
          {t('group.msg.offline')}
        </p>
      ) : null}
      {items === null ? null : items.length === 0 ? (
        notices.failed ? null : (
          <p class="gm-note">{t('alerts.noNotifications')}</p>
        )
      ) : (
        <ul>
          {items.map((notice) => (
            <li
              key={notice.id}
              class={notice.kind === 'lost' ? 'gm-item gm-item--lost' : 'gm-item'}
            >
              <b>
                {t(`group.msg.${notice.kind}`)}
                {notice.ghatId === null
                  ? null
                  : `: ${ghats.find((g) => g.id === notice.ghatId)?.name ?? notice.ghatId}`}
              </b>
              <small>
                {notice.you ? t('group.live.you') : notice.from || t('group.live.member')} · {group}{' '}
                · {when(notice.at)}
              </small>
            </li>
          ))}
        </ul>
      )}
      <p class="gm-note">{t('group.msg.note')}</p>
    </div>
  );
}
