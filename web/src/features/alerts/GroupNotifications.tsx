import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { hrefFor } from '../../app/router';
import { user } from '../../shared/auth/google';
import { loadGroup, type GroupLoad } from '../../shared/group/groupClient';
import { NoticeList, useNotices } from '../../shared/group/notices';
import { t, type MessageKey } from '../../shared/i18n/i18n';
import { Icon } from '../../shared/ui/Icon';

function GroupCard({ title, text }: { readonly title: string; readonly text: MessageKey }) {
  return (
    <a class="sf-group" href={hrefFor('group')}>
      <span class="sf-river__badge">
        <Icon name="chat" size={24} />
      </span>
      <span>
        <b>{title}</b>
        <small>{t(text)}</small>
      </span>
      <Icon name="next" size={16} />
    </a>
  );
}

/** The Safety screen's Notifications: messages from the person's group (ADR 0023). */
export function GroupNotifications() {
  const load = useSignal<GroupLoad | 'loading' | 'failed'>('loading');
  const who = user.value?.email ?? null;
  useEffect(() => {
    load.value = 'loading';
    if (who === null) return;
    void loadGroup().then(
      (result) => {
        load.value = result;
      },
      () => {
        load.value = 'failed';
      },
    );
  }, [who]);

  const current = who === null ? null : load.value;
  const group = typeof current === 'object' && current?.status === 'in' ? current.group : null;
  const notices = useNotices(group?.id ?? null);

  if (current === 'loading') return <p class="gm-note">{t('group.live.loading')}</p>;
  if (current === 'failed') return <p class="gm-note">{t('group.msg.offline')}</p>;
  if (group === null) {
    return <GroupCard title={t('alerts.noNotifications')} text="group.msg.joinFirst" />;
  }
  const name = group.name ?? t('group.live.unnamed');
  return (
    <>
      <NoticeList notices={notices} group={name} />
      <GroupCard title={name} text="group.msg.open" />
    </>
  );
}
