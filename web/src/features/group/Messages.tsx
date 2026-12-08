import { useSignal } from '@preact/signals';
import type { ComponentProps } from 'preact';
import { NoticeList, useNotices } from '../../shared/group/notices';
import { GroupDetail } from './GroupDesign';
import { SendMessage } from './SendMessage';

type DetailProps = Omit<ComponentProps<typeof GroupDetail>, 'onMessage' | 'notice'>;

/** The group screen with messages: the Send message tile opens the choices; the list sits below. */
export function GroupWithMessages({
  groupId,
  ...detail
}: DetailProps & { readonly groupId: string }) {
  const sending = useSignal(false);
  const notices = useNotices(groupId);
  return (
    <GroupDetail
      {...detail}
      onMessage={() => {
        sending.value = !sending.value;
      }}
      notice={
        <>
          {sending.value ? <SendMessage groupId={groupId} onSent={notices.reload} /> : null}
          <NoticeList notices={notices} group={detail.name} />
        </>
      }
    />
  );
}
