import { describe, expect, it } from 'vitest';
import {
  cleanGroupName,
  createGroup,
  distanceM,
  joinGroup,
  loadGroup,
  loadGroupConsent,
  loadMembers,
  mergeMembers,
  parseRoomState,
  positionMessage,
  recordGroupConsent,
  groupConsentRecorded,
  withdrawGroupConsent,
  allowBack,
  liveSwitchedOff,
  loadRemoved,
  removeMember,
  transferOwner,
  sharing,
} from './groupClient';

const GROUP_ID = 'abcdefghijklmnopqrstuvwxyz';

function fake(status: number, body: unknown = {}) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const request = ((input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: input instanceof Request ? input.url : input.toString(), init });
    if (status === 204) return Promise.resolve(new Response(null, { status }));
    return Promise.resolve(Response.json(body, { status }));
  }) as typeof fetch;
  return { request, calls };
}

describe('group client: sharing on by default only after agreement', () => {
  const record = (
    decision: string,
    at: string,
    noticeVersion = 'group-1',
    purposeId = 'group',
  ) => ({
    purposeId,
    noticeVersion,
    locale: 'en',
    decision,
    at,
  });

  it('is true only when the latest group record for this notice version is a grant', async () => {
    const granted = fake(200, { consents: [record('granted', '2026-11-01T00:00:00Z')] });
    expect(await loadGroupConsent(granted.request)).toBe(true);
    expect(granted.calls[0]?.url).toBe('/api/v1/me/consents');

    const withdrawn = fake(200, {
      consents: [
        record('withdrawn', '2026-11-03T00:00:00Z'),
        record('granted', '2026-11-01T00:00:00Z'),
      ],
    });
    expect(await loadGroupConsent(withdrawn.request)).toBe(false);
  });

  it('is false for another purpose, an old notice version, no records or a failed request', async () => {
    const other = fake(200, {
      consents: [
        record('granted', '2026-11-01T00:00:00Z', 'group-1', 'sign-in'),
        record('granted', '2026-11-01T00:00:00Z', 'group-0'),
      ],
    });
    expect(await loadGroupConsent(other.request)).toBe(false);
    expect(await loadGroupConsent(fake(200, { consents: [] }).request)).toBe(false);
    expect(await loadGroupConsent(fake(401).request)).toBe(false);
    expect(await loadGroupConsent(() => Promise.reject(new Error('offline')))).toBe(false);
  });
});

describe('group client: member list', () => {
  const A = 'aaaaaaaaaaaaaaaa';
  const B = 'bbbbbbbbbbbbbbbb';
  const C = 'cccccccccccccccc';

  it('reads the member list and rejects anything off contract', async () => {
    const body = {
      members: [
        { id: A, name: 'Asha', role: 'owner', you: false },
        { id: B, name: 'Ravi', role: 'member', you: true },
      ],
    };
    const ok = fake(200, body);
    expect(await loadMembers(GROUP_ID, ok.request)).toEqual(body.members);
    expect(ok.calls[0]?.url).toBe(`/api/v1/groups/${GROUP_ID}/members`);
    expect(await loadMembers(GROUP_ID, fake(404).request)).toBeNull();
    expect(
      await loadMembers(
        GROUP_ID,
        fake(200, { members: [{ id: 'x', name: 'A', role: 'owner', you: false }] }).request,
      ),
    ).toBeNull();
    expect(await loadMembers('not-a-group', fake(200, body).request)).toBeNull();
  });

  it('shows everyone, online or not, with positions only from the live room', () => {
    const merged = mergeMembers(
      [
        { id: A, name: 'Asha', role: 'owner', you: false },
        { id: B, name: 'Ravi', role: 'member', you: true },
      ],
      [
        { id: B, name: 'Ravi', role: 'member', you: true, pos: null },
        {
          id: C,
          name: 'Sita',
          role: 'member',
          you: false,
          pos: { lat: 17, lng: 81.8, acc: 5, ageS: 3 },
        },
      ],
    );
    expect(merged).toEqual([
      { id: A, name: 'Asha', role: 'owner', you: false, online: false, pos: null },
      { id: B, name: 'Ravi', role: 'member', you: true, online: true, pos: null },
      {
        id: C,
        name: 'Sita',
        role: 'member',
        you: false,
        online: true,
        pos: { lat: 17, lng: 81.8, acc: 5, ageS: 3 },
      },
    ]);
  });
});

describe('group client: groups API', () => {
  it('reads the active group and treats 404/503 as unavailable and 401 as sign-in', async () => {
    const active = {
      groups: [
        { id: GROUP_ID, role: 'owner', state: 'active', expiresAt: '2027-07-07', memberCount: 3 },
      ],
    };
    expect(await loadGroup(fake(200, active).request)).toEqual({
      status: 'in',
      group: {
        id: GROUP_ID,
        name: null,
        joinCode: null,
        role: 'owner',
        memberCount: 3,
        expiresAt: '2027-07-07',
      },
    });
    expect(await loadGroup(fake(200, { groups: [] }).request)).toEqual({ status: 'none' });
    expect(await loadGroup(fake(404).request)).toEqual({ status: 'unavailable' });
    expect(await loadGroup(fake(503).request)).toEqual({ status: 'unavailable' });
    expect(await loadGroup(fake(401).request)).toEqual({ status: 'signin' });
    await expect(loadGroup(fake(200, { groups: 'x' }).request)).rejects.toThrow();
  });

  it('sends cookies only to its own origin and never puts a position in a request', async () => {
    const { request, calls } = fake(201, { id: GROUP_ID, joinCode: 'ABCD2345' });
    expect(await createGroup('Family', request)).toEqual({ id: GROUP_ID, joinCode: 'ABCD2345' });
    expect(calls[0]?.init?.body).toBe('{"name":"Family"}');
    expect(calls[0]?.init?.credentials).toBe('same-origin');
    expect(calls[0]?.init?.body as string).not.toMatch(/lat|lng/);
  });

  it('checks the join code shape before sending and maps the answers', async () => {
    const bad = fake(200);
    expect(await joinGroup('no', bad.request)).toBe('invalid');
    expect(bad.calls).toHaveLength(0);
    expect(await joinGroup('abcd-2345', fake(200, { id: GROUP_ID }).request)).toBe('joined');
    expect(await joinGroup('ABCD2345', fake(409).request)).toBe('already');
    const full = { error: { code: 'GROUP_FULL', message: 'The group is full.' } };
    expect(await joinGroup('ABCD2345', fake(409, full).request)).toBe('full');
    expect(await joinGroup('ABCD2345', fake(400).request)).toBe('invalid');
    expect(await joinGroup('ABCD2345', fake(503).request)).toBe('error');
  });

  it('removes a member by handle only, and only reports success on 204', async () => {
    const bad = fake(204);
    expect(await removeMember(GROUP_ID, 'Ravi', bad.request)).toBe(false);
    expect(bad.calls).toHaveLength(0);
    const good = fake(204);
    expect(await removeMember(GROUP_ID, '0123456789abcdef', good.request)).toBe(true);
    expect(good.calls[0]?.url).toBe(`/api/v1/groups/${GROUP_ID}/remove`);
    expect(good.calls[0]?.init?.body).toBe('{"member":"0123456789abcdef"}');
    expect(await removeMember(GROUP_ID, '0123456789abcdef', fake(404).request)).toBe(false);
  });

  it('tells live sharing switched off (404) from switched on (426) and from a network failure', async () => {
    const off = fake(404);
    expect(await liveSwitchedOff(GROUP_ID, off.request)).toBe(true);
    expect(off.calls[0]?.url).toBe(`/api/v1/groups/${GROUP_ID}/live`);
    expect(await liveSwitchedOff(GROUP_ID, fake(426).request)).toBe(false);
    expect(await liveSwitchedOff(GROUP_ID, fake(401).request)).toBe(false);
    const down: typeof fetch = () => Promise.reject(new Error('offline'));
    expect(await liveSwitchedOff(GROUP_ID, down)).toBe(false);
  });

  it('reads the removed list and allows a person back by handle only', async () => {
    const list = { removed: [{ id: '0123456789abcdef', name: 'Ravi' }] };
    const read = fake(200, list);
    expect(await loadRemoved(GROUP_ID, read.request)).toEqual(list.removed);
    expect(read.calls[0]?.url).toBe(`/api/v1/groups/${GROUP_ID}/removed`);
    expect(await loadRemoved(GROUP_ID, fake(404).request)).toBeNull();
    expect(
      await loadRemoved(GROUP_ID, fake(200, { removed: [{ id: 'x', name: 'R' }] }).request),
    ).toBeNull();
    const bad = fake(204);
    expect(await allowBack(GROUP_ID, 'Ravi', bad.request)).toBe(false);
    expect(bad.calls).toHaveLength(0);
    const good = fake(204);
    expect(await allowBack(GROUP_ID, '0123456789abcdef', good.request)).toBe(true);
    expect(good.calls[0]?.url).toBe(`/api/v1/groups/${GROUP_ID}/allow`);
    expect(good.calls[0]?.init?.body).toBe('{"member":"0123456789abcdef"}');
    expect(await allowBack(GROUP_ID, '0123456789abcdef', fake(404).request)).toBe(false);
  });

  it('tells a removed person apart from a wrong code when joining', async () => {
    const removed = { error: { code: 'REMOVED', message: 'The group owner removed you.' } };
    expect(await joinGroup('ABCD2345', fake(403, removed).request)).toBe('removed');
    expect(await joinGroup('ABCD2345', fake(403).request)).toBe('error');
  });

  it('hands ownership to a member by handle only, and only reports success on 204', async () => {
    const bad = fake(204);
    expect(await transferOwner(GROUP_ID, 'Ravi', bad.request)).toBe(false);
    expect(bad.calls).toHaveLength(0);
    const good = fake(204);
    expect(await transferOwner(GROUP_ID, '0123456789abcdef', good.request)).toBe(true);
    expect(good.calls[0]?.url).toBe(`/api/v1/groups/${GROUP_ID}/transfer`);
    expect(good.calls[0]?.init?.body).toBe('{"member":"0123456789abcdef"}');
    expect(await transferOwner(GROUP_ID, '0123456789abcdef', fake(404).request)).toBe(false);
  });

  it('records group consent with the notice version and locale', async () => {
    const { request, calls } = fake(201, { recorded: true });
    expect(await recordGroupConsent('te', request)).toBe(true);
    expect(JSON.parse(calls[0]?.init?.body as string)).toEqual({
      purposeId: 'group',
      noticeVersion: 'group-1',
      locale: 'te',
      decision: 'granted',
    });
  });
});

describe('group client: live room', () => {
  it('sends a cleaned group name and refuses a bad one without a request', async () => {
    const named = fake(201, { id: GROUP_ID, joinCode: 'ABCD2345' });
    expect(await createGroup('  Raju   Family ', named.request)).not.toBeNull();
    expect(named.calls[0]?.init?.body).toBe('{"name":"Raju Family"}');
    const bad = fake(201, { id: GROUP_ID, joinCode: 'ABCD2345' });
    expect(await createGroup('Raju-Family!', bad.request)).toBeNull();
    expect(bad.calls).toHaveLength(0);
    // A name is required: an empty one is refused without a request.
    expect(await createGroup('   ', bad.request)).toBeNull();
    expect(bad.calls).toHaveLength(0);
    // A name another active group uses comes back as 'taken'.
    const taken = fake(409, { error: { code: 'NAME_TAKEN', message: 'x' } });
    expect(await createGroup('Family', taken.request)).toBe('taken');
    expect(cleanGroupName('a'.repeat(17))).toBeNull();
    expect(cleanGroupName('రాజు కుటుంబం')).toBe('రాజు కుటుంబం');
  });

  it('starts with sharing off', () => {
    expect(sharing.value).toBe(false);
  });

  it('parses room state strictly', () => {
    const ok = JSON.stringify({
      t: 'state',
      members: [
        { id: 'a', name: 'Asha', you: true, pos: null },
        { id: 'b', name: 'Ravi', you: false, pos: { lat: 17, lng: 81.7, acc: 9, ageS: 4 } },
      ],
    });
    expect(parseRoomState(ok)).toHaveLength(2);
    for (const bad of [
      'x',
      '{"t":"other","members":[]}',
      '{"t":"state","members":[{"id":"a"}]}',
      '{"t":"state","members":[{"id":"a","name":"A","you":false,"pos":{"lat":"1"}}]}',
      42,
    ]) {
      expect(parseRoomState(bad)).toBeNull();
    }
  });

  it('builds a position message only when the device position is on', () => {
    expect(positionMessage({ status: 'idle' })).toBeNull();
    expect(positionMessage({ status: 'off', reason: 'denied' })).toBeNull();
    expect(
      JSON.parse(
        positionMessage({ status: 'on', position: { lat: 17, lng: 81.7, accuracyM: 12.6 } }) ?? '',
      ),
    ).toEqual({ t: 'pos', lat: 17, lng: 81.7, acc: 13 });
  });

  it('measures distance in metres', () => {
    const d = distanceM({ lat: 17.0, lng: 81.7 }, { lat: 17.01, lng: 81.7 });
    expect(d).toBeGreaterThan(1100);
    expect(d).toBeLessThan(1120);
  });
});

describe('withdrawing the sharing agreement', () => {
  it('records the withdrawal and asks again next time', async () => {
    groupConsentRecorded.value = true;
    const bodies: string[] = [];
    const request: typeof fetch = (_input, init) => {
      bodies.push(typeof init?.body === 'string' ? init.body : '');
      return Promise.resolve(new Response(null, { status: 201 }));
    };
    expect(await withdrawGroupConsent('te', request)).toBe(true);
    expect(JSON.parse(bodies[0] ?? '')).toMatchObject({ decision: 'withdrawn' });
    expect(groupConsentRecorded.value).toBe(false);
  });

  it('keeps showing the agreement when the withdrawal is not recorded', async () => {
    groupConsentRecorded.value = true;
    const request: typeof fetch = () => Promise.resolve(new Response(null, { status: 503 }));
    expect(await withdrawGroupConsent('en', request)).toBe(false);
    expect(groupConsentRecorded.value).toBe(true);
    groupConsentRecorded.value = false;
  });
});
