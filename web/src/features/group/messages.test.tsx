import { render } from 'preact-render-to-string';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadNotices, sendNotice, type Notice } from '../../shared/group/noticeClient';
import { NoticeList } from '../../shared/group/notices';
import { LOCALES, setLocale, t } from '../../shared/i18n/i18n';
import { accessibilityIssues } from '../../shared/testing/html';
import { GroupNotifications } from '../alerts/GroupNotifications';
import { GroupDetail } from './GroupDesign';
import { SendMessage } from './SendMessage';

const GROUP = 'a'.repeat(26);
const ROW: Notice = {
  id: 'n1',
  kind: 'meet',
  ghatId: 'kotilingala-revu',
  from: 'Ravi',
  you: false,
  at: '2026-12-08T10:00:00.000Z',
};

const answer = (status: number, body: unknown = {}) =>
  vi.fn<typeof fetch>(() => Promise.resolve(new Response(JSON.stringify(body), { status })));

afterEach(async () => {
  await setLocale('te');
});

describe('group message client', () => {
  it('sends only the chosen kind and ghat', async () => {
    const request = answer(201);
    expect(await sendNotice(GROUP, 'meet', 'kotilingala-revu', request)).toBe('sent');
    const [path, init] = request.mock.calls[0] ?? [];
    expect(path).toBe(`/api/v1/groups/${GROUP}/notices`);
    expect(JSON.parse(init?.body as string)).toEqual({ kind: 'meet', ghatId: 'kotilingala-revu' });
  });

  it('tells a wait from a failure', async () => {
    expect(await sendNotice(GROUP, 'safe', null, answer(429))).toBe('limit');
    expect(await sendNotice(GROUP, 'safe', null, answer(404))).toBe('error');
  });

  it('refuses a list it cannot trust, so it is never shown as "no messages"', async () => {
    expect(await loadNotices(GROUP, answer(200, { notices: [ROW] }))).toEqual([ROW]);
    await expect(loadNotices(GROUP, answer(503))).rejects.toThrow();
    await expect(
      loadNotices(GROUP, answer(200, { notices: [{ ...ROW, kind: 'text' }] })),
    ).rejects.toThrow();
  });
});

describe('group message screens', () => {
  const reload = () => undefined;

  it.each(LOCALES)('offers the five messages accessibly in %s', async (code) => {
    await setLocale(code);
    const html = render(<SendMessage groupId={GROUP} onSent={reload} />);
    for (const kind of ['safe', 'where', 'wait', 'meet', 'lost'] as const) {
      expect(html).toContain(t(`group.msg.${kind}`));
    }
    expect(html).not.toContain('<input');
    expect(html).not.toContain('<textarea');
    expect(accessibilityIssues(`<h1>x</h1>${html}`)).toEqual([]);
  });

  it('shows who sent what, and that phones are not alerted', async () => {
    await setLocale('en');
    const html = render(
      <NoticeList notices={{ items: [ROW], failed: false, reload }} group="Family" />,
    );
    expect(html).toContain(t('group.msg.meet'));
    expect(html).toContain('Ravi');
    expect(html).toContain('Family');
    expect(html).toContain(t('group.msg.note'));
  });

  it('does not claim there are no messages when it could not check', async () => {
    await setLocale('en');
    const html = render(
      <NoticeList notices={{ items: [], failed: true, reload }} group="Family" />,
    );
    expect(html).toContain(t('group.msg.offline'));
    expect(html).not.toContain(t('alerts.noNotifications'));
  });

  it('asks a signed-out person to join a group first', async () => {
    await setLocale('en');
    expect(render(<GroupNotifications />)).toContain(t('group.msg.joinFirst'));
  });

  it('turns the Chat tile into Send message only when messages are on', async () => {
    await setLocale('en');
    const detail = { name: 'Family', members: 2, sharing: 0, onBack: reload };
    expect(render(<GroupDetail {...detail}>x</GroupDetail>)).toContain(t('fg.group.chat'));
    const on = render(
      <GroupDetail {...detail} onMessage={reload}>
        x
      </GroupDetail>,
    );
    expect(on).toContain(t('group.msg.send'));
  });
});
