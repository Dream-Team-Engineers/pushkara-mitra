import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import core from '../../migrations/0002_backend_core.sql?raw';
import groupName from '../../migrations/0004_group_name.sql?raw';
import groupBlock from '../../migrations/0005_group_block.sql?raw';
import groupRequest from '../../migrations/0016_group_request.sql?raw';
import partnersMigration from '../../migrations/0007_partners.sql?raw';
import pushMigration from '../../migrations/0010_partner_push.sql?raw';
import businessMigration from '../../migrations/0014_business_partners.sql?raw';
import memberName from '../../migrations/0009_member_name.sql?raw';
import codeVersion from '../../migrations/0012_group_code_version.sql?raw';
import blockName from '../../migrations/0013_group_block_name.sql?raw';
import { sha256Hex } from '../../src/db/ids';
import { d1Repository } from '../../src/db/repository';
import { parseMessage } from '../../src/durable-objects/GroupLocation';
import { cleanGroupName, groupExpirySeconds } from '../../src/routes/v1';
import worker, { type Env } from '../../src/index';
import { createSessionToken, pseudonymFor, SESSION_COOKIE } from '../../src/security/session';

/** Live group room (ADR 0017): access checks, sharing, stop, leave. Synthetic people only. */
const SECRET = 'test-secret-value-that-is-long-enough-0123456789';
const bindings = env as unknown as { DB: D1Database; GROUP_LOCATION: DurableObjectNamespace };
const DB = bindings.DB;
const ORIGIN = 'https://example.test';

const ENABLED: Env = {
  DB,
  SESSION_SECRET: SECRET,
  FLAG_GROUPS: 'enabled',
  FLAG_GROUP_LOCATION: 'enabled',
  GROUP_LOCATION: bindings.GROUP_LOCATION,
};

let counter = 0;
const uniqueIp = () => `198.51.${String(Math.floor(counter / 250))}.${String(++counter % 250)}`;

function call(path: string, init: RequestInit = {}, e: Env = ENABLED): Promise<Response> {
  const headers = new Headers(init.headers);
  if (!headers.has('CF-Connecting-IP')) headers.set('CF-Connecting-IP', uniqueIp());
  return worker.fetch(new Request(`${ORIGIN}${path}`, { ...init, headers }), e);
}

function post(path: string, body: unknown, cookie: string): Promise<Response> {
  return call(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: cookie },
    body: JSON.stringify(body),
  });
}

function upgrade(
  groupId: string,
  cookie: string,
  e: Env = ENABLED,
  extra: Record<string, string> = {},
): Promise<Response> {
  return call(
    `/api/v1/groups/${groupId}/live`,
    { headers: { Upgrade: 'websocket', Origin: ORIGIN, Cookie: cookie, ...extra } },
    e,
  );
}

async function signIn(sub: string, name: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const sid = `sid-${sub}-${crypto.randomUUID()}`;
  await d1Repository(DB).createSession({
    idHash: await sha256Hex(sid),
    subjectRef: await pseudonymFor(sub, SECRET),
    createdAt: new Date(now * 1000).toISOString(),
    expiresAt: new Date((now + 3600) * 1000).toISOString(),
  });
  const token = await createSessionToken({ sub, name }, SECRET, now, sid);
  return `${SESSION_COOKIE}=${token}`;
}

interface Row {
  id: string;
  name: string;
  role: 'owner' | 'member';
  you: boolean;
  pos: { lat: number; lng: number; acc: number; ageS: number } | null;
}

/** Collects room messages so a test can wait for the first state that matches. */
function listen(socket: WebSocket) {
  const states: Row[][] = [];
  const waiters: { check: (rows: Row[]) => boolean; resolve: (rows: Row[]) => void }[] = [];
  let closed = false;
  socket.addEventListener('message', (event) => {
    const body = JSON.parse(String(event.data)) as { t: string; members: Row[] };
    states.push(body.members);
    for (const waiter of [...waiters]) {
      if (waiter.check(body.members)) {
        waiters.splice(waiters.indexOf(waiter), 1);
        waiter.resolve(body.members);
      }
    }
  });
  socket.addEventListener('close', () => {
    closed = true;
  });
  return {
    next: (check: (rows: Row[]) => boolean) =>
      new Promise<Row[]>((resolve, reject) => {
        const found = states.find(check);
        if (found !== undefined) {
          resolve(found);
          return;
        }
        waiters.push({ check, resolve });
        setTimeout(() => {
          reject(new Error('no matching room state'));
        }, 3000);
      }),
    isClosed: () => closed,
  };
}

async function connect(groupId: string, cookie: string) {
  const response = await upgrade(groupId, cookie);
  expect(response.status).toBe(101);
  const socket = response.webSocket;
  if (socket === null) throw new Error('no socket');
  socket.accept();
  return { socket, room: listen(socket) };
}

function decide(cookie: string, decision: 'granted' | 'withdrawn', noticeVersion = 'group-1') {
  const body = { purposeId: 'group', noticeVersion, locale: 'en', decision };
  return post('/api/v1/me/consents', body, cookie);
}

async function agree(cookie: string): Promise<void> {
  expect((await decide(cookie, 'granted')).status).toBe(201);
}

const POSITION = JSON.stringify({ t: 'pos', lat: 17.0084123, lng: 81.7669456, acc: 12.4 });

async function createGroup(cookie: string): Promise<{ id: string; joinCode: string }> {
  const response = await post('/api/v1/groups', { name: freshName() }, cookie);
  expect(response.status).toBe(201);
  return response.json();
}

beforeAll(async () => {
  const migration = [
    core,
    groupName,
    groupBlock,
    groupRequest,
    partnersMigration,
    memberName,
    codeVersion,
    blockName,
    pushMigration,
    businessMigration,
  ].join('\n\n');
  for (const statement of migration.split(/;\s*\n\s*\n/)) {
    const sql = statement.replaceAll(/^--.*$/gm, '').trim();
    if (sql === '') continue;
    try {
      await DB.prepare(sql).run();
    } catch (error) {
      const text = String(error);
      if (!text.includes('already exists') && !text.includes('duplicate column')) throw error;
    }
  }
});

/** Group names are required and unique, so each test group gets its own. */
let nameCounter = 0;
function freshName(): string {
  nameCounter += 1;
  return `Team${String(nameCounter)}`;
}

describe('live room access', () => {
  it('is off unless FLAG_GROUP_LOCATION is exactly "enabled"', async () => {
    const cookie = await signIn('owner-flag', 'Asha Rao');
    const group = await createGroup(cookie);
    for (const value of [undefined, '', 'true', 'ENABLED']) {
      const e: Env = { ...ENABLED };
      delete e.FLAG_GROUP_LOCATION;
      if (value !== undefined) e.FLAG_GROUP_LOCATION = value;
      expect((await upgrade(group.id, cookie, e)).status).toBe(404);
    }
  });

  it('needs a WebSocket upgrade, the same origin, sign-in and membership', async () => {
    const cookie = await signIn('owner-access', 'Asha Rao');
    const group = await createGroup(cookie);
    const plain = await call(`/api/v1/groups/${group.id}/live`, {
      headers: { Origin: ORIGIN, Cookie: cookie },
    });
    expect(plain.status).toBe(426);
    expect((await upgrade(group.id, cookie, ENABLED, { Origin: 'https://evil.test' })).status).toBe(
      403,
    );
    expect((await upgrade(group.id, '')).status).toBe(401);
    const stranger = await signIn('stranger', 'Ravi K');
    expect((await upgrade(group.id, stranger)).status).toBe(404);
    expect((await upgrade('a'.repeat(26), cookie)).status).toBe(404);
  });

  it('answers 503 without the room binding and never pretends to connect', async () => {
    const cookie = await signIn('owner-nobinding', 'Asha Rao');
    const group = await createGroup(cookie);
    const e: Env = { ...ENABLED };
    delete e.GROUP_LOCATION;
    expect((await upgrade(group.id, cookie, e)).status).toBe(503);
  });
});

describe('live room sharing', () => {
  it('shows members by first name, shares a rounded position, ignores bad input and stops', async () => {
    const ownerCookie = await signIn('owner-share', 'Asha Rao');
    const memberCookie = await signIn('member-share', 'Ravi Kumar');
    const group = await createGroup(ownerCookie);
    const joined = await post('/api/v1/groups/join', { code: group.joinCode }, memberCookie);
    expect(joined.status).toBe(200);

    await agree(memberCookie);
    const owner = await connect(group.id, ownerCookie);
    const first = await owner.room.next((rows) => rows.length === 1);
    expect(first[0]).toMatchObject({ name: 'Asha', role: 'owner', you: true, pos: null });

    const member = await connect(group.id, memberCookie);
    await owner.room.next((rows) => rows.length === 2);

    member.socket.send('not json');
    member.socket.send(JSON.stringify({ t: 'pos', lat: 200, lng: 81.7, acc: 10 }));
    member.socket.send(JSON.stringify({ t: 'pos', lat: 17.0084123, lng: 81.7669456, acc: 12.4 }));
    const shared = await owner.room.next((rows) =>
      rows.some((row) => row.name === 'Ravi' && row.pos !== null),
    );
    const ravi = shared.find((row) => row.name === 'Ravi');
    expect(ravi?.you).toBe(false);
    expect(ravi?.role).toBe('member');
    expect(ravi?.pos).toMatchObject({ lat: 17.00841, lng: 81.76695, acc: 12 });
    expect(ravi?.id).toMatch(/^[a-f0-9]{16}$/);

    member.socket.send(JSON.stringify({ t: 'stop' }));
    await owner.room.next((rows) =>
      rows.some((row) => row.name === 'Ravi' && row.pos === null && rows.length === 2),
    );

    member.socket.close(1000, 'done');
    await owner.room.next((rows) => rows.length === 1);
    owner.socket.close(1000, 'done');
  });

  it('closes the connection of a member who leaves the group', async () => {
    const ownerCookie = await signIn('owner-leave', 'Asha Rao');
    const memberCookie = await signIn('member-leave', 'Ravi Kumar');
    const group = await createGroup(ownerCookie);
    await post('/api/v1/groups/join', { code: group.joinCode }, memberCookie);

    const owner = await connect(group.id, ownerCookie);
    const member = await connect(group.id, memberCookie);
    await owner.room.next((rows) => rows.length === 2);

    const left = await post(`/api/v1/groups/${group.id}/leave`, {}, memberCookie);
    expect(left.status).toBe(204);
    await owner.room.next((rows) => rows.length === 1 && rows[0]?.name === 'Asha');
    expect((await upgrade(group.id, memberCookie)).status).toBe(404);
    owner.socket.close(1000, 'done');
    expect(member.room.isClosed() || member.socket.readyState !== WebSocket.OPEN).toBe(true);
  });
});

describe('member limit and removal', () => {
  it('refuses the eleventh person and does not spend a code use for them', async () => {
    const ownerCookie = await signIn('owner-full', 'Asha Rao');
    const group = await createGroup(ownerCookie);
    for (let i = 1; i < 10; i++) {
      const cookie = await signIn(`member-full-${String(i)}`, 'Ravi');
      expect((await post('/api/v1/groups/join', { code: group.joinCode }, cookie)).status).toBe(
        200,
      );
    }
    const late = await signIn('member-full-late', 'Late');
    const refused = await post('/api/v1/groups/join', { code: group.joinCode }, late);
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ error: { code: 'GROUP_FULL' } });
    const rows = await DB.prepare('SELECT uses_left FROM invitation WHERE group_id = ?')
      .bind(group.id)
      .all<{ uses_left: number }>();
    expect(rows.results[0]?.uses_left).toBe(50 - 9);
  });

  it('lets only the owner remove a member, closes their connection and blocks their return', async () => {
    const ownerCookie = await signIn('owner-remove', 'Asha Rao');
    const memberCookie = await signIn('member-remove', 'Ravi Kumar');
    const otherCookie = await signIn('other-remove', 'Sita Devi');
    const group = await createGroup(ownerCookie);
    await post('/api/v1/groups/join', { code: group.joinCode }, memberCookie);
    await post('/api/v1/groups/join', { code: group.joinCode }, otherCookie);

    const owner = await connect(group.id, ownerCookie);
    const member = await connect(group.id, memberCookie);
    const closed = new Promise<number>((resolve) => {
      member.socket.addEventListener('close', (event) => {
        resolve(event.code);
      });
    });
    const rows = await owner.room.next((list) => list.length === 2);
    const ravi = rows.find((row) => row.name === 'Ravi');
    const asha = rows.find((row) => row.you);
    if (ravi === undefined || asha === undefined) throw new Error('rows missing');
    const path = `/api/v1/groups/${group.id}/remove`;

    // A member cannot remove anyone; nobody can remove the owner; bad bodies are refused.
    expect((await post(path, { member: ravi.id }, otherCookie)).status).toBe(404);
    expect((await post(path, { member: asha.id }, ownerCookie)).status).toBe(404);
    expect((await post(path, { member: 'nothex' }, ownerCookie)).status).toBe(400);
    expect((await post(path, { member: ravi.id, x: 1 }, ownerCookie)).status).toBe(400);
    expect((await post(path, { member: 'f'.repeat(16) }, ownerCookie)).status).toBe(404);

    expect((await post(path, { member: ravi.id }, ownerCookie)).status).toBe(204);
    expect(await closed).toBe(4002);
    await owner.room.next((list) => list.length === 1);
    expect((await upgrade(group.id, memberCookie)).status).toBe(404);
    // The code is unchanged for everyone else, but the removed person cannot rejoin with it, and is
    // told why so they know to ask the owner.
    const refusedAgain = await post('/api/v1/groups/join', { code: group.joinCode }, memberCookie);
    expect(refusedAgain.status).toBe(403);
    expect(await refusedAgain.json()).toMatchObject({ error: { code: 'REMOVED' } });
    expect((await post(path, { member: ravi.id }, ownerCookie)).status).toBe(404);
    const newcomer = await signIn('newcomer-remove', 'Gita');
    expect((await post('/api/v1/groups/join', { code: group.joinCode }, newcomer)).status).toBe(
      200,
    );
    owner.socket.close(1000, 'done');
  });

  it('lets only the owner hand ownership to another member, leaving exactly one owner', async () => {
    const ownerCookie = await signIn('owner-transfer', 'Asha Rao');
    const memberCookie = await signIn('member-transfer', 'Ravi Kumar');
    const otherCookie = await signIn('other-transfer', 'Sita Devi');
    const group = await createGroup(ownerCookie);
    await post('/api/v1/groups/join', { code: group.joinCode }, memberCookie);
    await post('/api/v1/groups/join', { code: group.joinCode }, otherCookie);

    const roster = async (cookie: string) => {
      const response = await call(`/api/v1/groups/${group.id}/members`, {
        headers: { Cookie: cookie },
      });
      const body: { members: { id: string; name: string; role: string; you: boolean }[] } =
        await response.json();
      return body.members;
    };
    const before = await roster(ownerCookie);
    const ravi = before.find((row) => row.name === 'Ravi');
    const asha = before.find((row) => row.you);
    if (ravi === undefined || asha === undefined) throw new Error('rows missing');
    const path = `/api/v1/groups/${group.id}/transfer`;

    // A member cannot hand it over; the owner cannot hand it to themselves; bad bodies are refused.
    expect((await post(path, { member: ravi.id }, otherCookie)).status).toBe(404);
    expect((await post(path, { member: asha.id }, ownerCookie)).status).toBe(404);
    expect((await post(path, { member: 'nothex' }, ownerCookie)).status).toBe(400);
    expect((await post(path, { member: ravi.id, x: 1 }, ownerCookie)).status).toBe(400);
    expect((await post(path, { member: 'f'.repeat(16) }, ownerCookie)).status).toBe(404);
    expect((await roster(ownerCookie)).filter((row) => row.role === 'owner')).toHaveLength(1);

    expect((await post(path, { member: ravi.id }, ownerCookie)).status).toBe(204);
    const after = await roster(memberCookie);
    expect(after.filter((row) => row.role === 'owner')).toHaveLength(1);
    expect(after.find((row) => row.name === 'Ravi')?.role).toBe('owner');
    expect(after.find((row) => row.name === 'Asha')?.role).toBe('member');

    // The previous owner has lost the owner powers; the new owner has them.
    expect((await post(path, { member: ravi.id }, ownerCookie)).status).toBe(404);
    expect(
      (await post(`/api/v1/groups/${group.id}/remove`, { member: ravi.id }, ownerCookie)).status,
    ).toBe(404);
    const sita = after.find((row) => row.name === 'Sita');
    if (sita === undefined) throw new Error('rows missing');
    expect(
      (await post(`/api/v1/groups/${group.id}/remove`, { member: sita.id }, memberCookie)).status,
    ).toBe(204);
  });
});

describe('removed people', () => {
  it('lets only the owner list the removed by first name and allow them back with the same code', async () => {
    const ownerCookie = await signIn('owner-allow', 'Asha Rao');
    const memberCookie = await signIn('member-allow', 'Ravi Kumar');
    const otherCookie = await signIn('other-allow', 'Sita Devi');
    const group = await createGroup(ownerCookie);
    await post('/api/v1/groups/join', { code: group.joinCode }, memberCookie);
    await post('/api/v1/groups/join', { code: group.joinCode }, otherCookie);

    const listPath = `/api/v1/groups/${group.id}/removed`;
    const allowPath = `/api/v1/groups/${group.id}/allow`;
    const removed = async (cookie: string) => {
      const response = await call(listPath, { headers: { Cookie: cookie } });
      const body: { removed?: unknown[] } = await response.json();
      return { status: response.status, body };
    };
    const roster = await call(`/api/v1/groups/${group.id}/members`, {
      headers: { Cookie: ownerCookie },
    });
    const rosterBody: { members: { id: string; name: string }[] } = await roster.json();
    const ravi = rosterBody.members.find((row) => row.name === 'Ravi');
    if (ravi === undefined) throw new Error('rows missing');

    // Nobody is removed yet; a member sees nothing of the list.
    expect((await removed(ownerCookie)).body.removed).toEqual([]);
    expect((await removed(otherCookie)).status).toBe(404);

    expect(
      (await post(`/api/v1/groups/${group.id}/remove`, { member: ravi.id }, ownerCookie)).status,
    ).toBe(204);
    const listed = await removed(ownerCookie);
    expect(listed.body.removed).toEqual([{ id: ravi.id, name: 'Ravi' }]);
    expect((await removed(otherCookie)).status).toBe(404);
    expect((await removed(memberCookie)).status).toBe(404);

    // Only the owner can allow back; bad bodies are refused; unknown handles look like nothing.
    expect((await post(allowPath, { member: ravi.id }, otherCookie)).status).toBe(404);
    expect((await post(allowPath, { member: 'nothex' }, ownerCookie)).status).toBe(400);
    expect((await post(allowPath, { member: ravi.id, x: 1 }, ownerCookie)).status).toBe(400);
    expect((await post(allowPath, { member: 'f'.repeat(16) }, ownerCookie)).status).toBe(404);
    expect((await post('/api/v1/groups/join', { code: group.joinCode }, memberCookie)).status).toBe(
      403,
    );

    expect((await post(allowPath, { member: ravi.id }, ownerCookie)).status).toBe(204);
    expect((await removed(ownerCookie)).body.removed).toEqual([]);
    expect((await post(allowPath, { member: ravi.id }, ownerCookie)).status).toBe(404);
    // Allowed back means the same code works again, as a plain member.
    expect((await post('/api/v1/groups/join', { code: group.joinCode }, memberCookie)).status).toBe(
      200,
    );
    const again = await call(`/api/v1/groups/${group.id}/members`, {
      headers: { Cookie: ownerCookie },
    });
    const againBody: { members: { name: string; role: string }[] } = await again.json();
    expect(againBody.members.find((row) => row.name === 'Ravi')?.role).toBe('member');
  });
});

describe('permanent join code', () => {
  it('shows every member the same code from creation, and invite returns it too', async () => {
    const ownerCookie = await signIn('owner-code', 'Asha Rao');
    const memberCookie = await signIn('member-code', 'Ravi Kumar');
    const group = await createGroup(ownerCookie);
    await post('/api/v1/groups/join', { code: group.joinCode }, memberCookie);
    for (const cookie of [ownerCookie, memberCookie]) {
      const listed = await call('/api/v1/groups', { headers: { Cookie: cookie } });
      const body: { groups: { id: string; joinCode?: string }[] } = await listed.json();
      expect(body.groups.find((g) => g.id === group.id)?.joinCode).toBe(group.joinCode);
    }
    const again = await post(`/api/v1/groups/${group.id}/invite`, {}, ownerCookie);
    expect(again.status).toBe(201);
    expect(await again.json()).toEqual({ joinCode: group.joinCode });
    expect((await post(`/api/v1/groups/${group.id}/invite`, {}, memberCookie)).status).toBe(404);
  });
});

describe('replacing a join code', () => {
  it('lets only the leader replace it, and the old code stops working', async () => {
    const ownerCookie = await signIn('owner-rotate', 'Asha Rao');
    const memberCookie = await signIn('member-rotate', 'Ravi Kumar');
    const late = await signIn('late-rotate', 'Gita');
    const group = await createGroup(ownerCookie);
    await post('/api/v1/groups/join', { code: group.joinCode }, memberCookie);
    const path = `/api/v1/groups/${group.id}/newcode`;
    expect((await post(path, {}, memberCookie)).status).toBe(404);
    const replaced = await post(path, {}, ownerCookie);
    expect(replaced.status).toBe(201);
    const { joinCode }: { joinCode: string } = await replaced.json();
    expect(joinCode).not.toBe(group.joinCode);
    expect((await post('/api/v1/groups/join', { code: group.joinCode }, late)).status).toBe(400);
    expect((await post('/api/v1/groups/join', { code: joinCode }, late)).status).toBe(200);
  });

  it('keeps a group until just after the event', () => {
    const end = Date.parse('2027-07-15T00:00:00+05:30') / 1000;
    expect(groupExpirySeconds(end - 200 * 86_400)).toBe(end);
    expect(groupExpirySeconds(end)).toBe(end + 14 * 86_400);
  });
});

describe('group name', () => {
  it('keeps up to 16 letters or digits in any script, with single spaces', () => {
    expect(cleanGroupName(undefined)).toBeNull();
    expect(cleanGroupName('   ')).toBeNull();
    expect(cleanGroupName('  Raju   Family ')).toBe('Raju Family');
    expect(cleanGroupName('Rao2027')).toBe('Rao2027');
    expect(cleanGroupName('రాజు కుటుంబం')).toBe('రాజు కుటుంబం');
    expect(cleanGroupName('राजू परिवार')).toBe('राजू परिवार');
    expect(cleanGroupName('a'.repeat(16))).toBe('a'.repeat(16));
    for (const bad of ['a'.repeat(17), 'Raju-Family', '<b>x</b>', 'Raju!', 'x\u0000y', 42, ['x']]) {
      expect(cleanGroupName(bad)).toBeUndefined();
    }
  });

  it('requires a name, keeps names unique, and lets only the owner rename', async () => {
    const ownerCookie = await signIn('owner-unique', 'Asha Rao');
    const otherCookie = await signIn('other-unique', 'Meena Rao');
    const memberCookie = await signIn('member-unique', 'Ravi Kumar');
    // A name is required.
    expect((await post('/api/v1/groups', {}, ownerCookie)).status).toBe(400);
    expect((await post('/api/v1/groups', { name: '   ' }, ownerCookie)).status).toBe(400);
    const made = await post('/api/v1/groups', { name: 'Godavari Yatra' }, ownerCookie);
    expect(made.status).toBe(201);
    const group: { id: string; joinCode: string } = await made.json();
    // The same name is refused for another group, whatever the letter case.
    const clash = await post('/api/v1/groups', { name: 'godavari yatra' }, otherCookie);
    expect(clash.status).toBe(409);
    expect(await clash.json()).toMatchObject({ error: { code: 'NAME_TAKEN' } });
    const second = await post('/api/v1/groups', { name: 'Second Group' }, otherCookie);
    expect(second.status).toBe(201);
    const secondGroup: { id: string } = await second.json();
    await post('/api/v1/groups/join', { code: group.joinCode }, memberCookie);
    // A member cannot rename; the answer matches a wrong id.
    const byMember = await post(
      `/api/v1/groups/${group.id}/rename`,
      { name: 'Mine Now' },
      memberCookie,
    );
    expect(byMember.status).toBe(404);
    // The owner cannot take another group's name, but may change case of their own.
    const taken = await post(
      `/api/v1/groups/${group.id}/rename`,
      { name: 'second group' },
      ownerCookie,
    );
    expect(taken.status).toBe(409);
    expect(
      (await post(`/api/v1/groups/${group.id}/rename`, { name: 'GODAVARI YATRA' }, ownerCookie))
        .status,
    ).toBe(204);
    expect(
      (await post(`/api/v1/groups/${group.id}/rename`, { name: 'Pushkara Trip' }, ownerCookie))
        .status,
    ).toBe(204);
    expect((await post(`/api/v1/groups/${group.id}/rename`, {}, ownerCookie)).status).toBe(400);
    expect(
      (await post(`/api/v1/groups/${group.id}/rename`, { name: 'Bad-Name!' }, ownerCookie)).status,
    ).toBe(400);
    // The new name is visible to members, and the old one is free again.
    const listed = await call('/api/v1/groups', { headers: { Cookie: memberCookie } });
    const body: { groups: { id: string; name: string | null }[] } = await listed.json();
    expect(body.groups.find((g) => g.id === group.id)?.name).toBe('Pushkara Trip');
    expect(secondGroup.id).not.toBe(group.id);
    expect(
      (
        await post(
          '/api/v1/groups',
          { name: 'Godavari Yatra' },
          await signIn('third-unique', 'Sita Devi'),
        )
      ).status,
    ).toBe(201);
  });

  it('stores the name, shows it to members, refuses a bad one and clears it on erasure', async () => {
    const ownerCookie = await signIn('owner-name', 'Asha Rao');
    const memberCookie = await signIn('member-name', 'Ravi Kumar');
    expect((await post('/api/v1/groups', { name: 'Raju-Family!' }, ownerCookie)).status).toBe(400);
    expect((await post('/api/v1/groups', { name: 'x', extra: 1 }, ownerCookie)).status).toBe(400);
    const made = await post('/api/v1/groups', { name: ' Raju  Family ' }, ownerCookie);
    expect(made.status).toBe(201);
    const group: { id: string; joinCode: string } = await made.json();
    await post('/api/v1/groups/join', { code: group.joinCode }, memberCookie);
    const listed = await call('/api/v1/groups', { headers: { Cookie: memberCookie } });
    const body: { groups: { id: string; name: string | null; role: string }[] } =
      await listed.json();
    expect(body.groups.find((g) => g.id === group.id)).toMatchObject({
      name: 'Raju Family',
      role: 'member',
    });
    const erased = await call('/api/v1/me', {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(erased.status).toBe(200);
    const row = await DB.prepare('SELECT name FROM group_ WHERE id = ?')
      .bind(group.id)
      .first<{ name: string | null }>();
    expect(row?.name).toBeNull();
  });
});

describe('room message parser', () => {
  it('accepts only exact position and stop messages within range', () => {
    expect(parseMessage('{"t":"stop"}')).toEqual({ t: 'stop' });
    expect(parseMessage('{"t":"pos","lat":17.1,"lng":81.7,"acc":5}')).toEqual({
      t: 'pos',
      lat: 17.1,
      lng: 81.7,
      acc: 5,
    });
    for (const bad of [
      '{"t":"stop","x":1}',
      '{"t":"pos","lat":17.1,"lng":81.7}',
      '{"t":"pos","lat":91,"lng":81.7,"acc":5}',
      '{"t":"pos","lat":17.1,"lng":181,"acc":5}',
      '{"t":"pos","lat":17.1,"lng":81.7,"acc":0}',
      '{"t":"pos","lat":17.1,"lng":81.7,"acc":5,"name":"x"}',
      '{"t":"pos","lat":"17","lng":81.7,"acc":5}',
      '[1]',
      'x'.repeat(201),
      42,
    ]) {
      expect(parseMessage(bad)).toBeNull();
    }
  });
});

describe('sharing agreement', () => {
  async function pair(tag: string) {
    const ownerCookie = await signIn(`owner-${tag}`, 'Asha Rao');
    const memberCookie = await signIn(`member-${tag}`, 'Ravi Kumar');
    const group = await createGroup(ownerCookie);
    await post('/api/v1/groups/join', { code: group.joinCode }, memberCookie);
    return { group, ownerCookie, memberCookie };
  }
  const shares = (name: string) => (rows: Row[]) =>
    rows.some((row) => row.name === name && row.pos !== null);
  const raviHidden = (rows: Row[]) => rows.some((row) => row.name === 'Ravi' && row.pos === null);

  it('lets a member without an agreement watch, but relays no position from them', async () => {
    const { group, ownerCookie, memberCookie } = await pair('noconsent');
    await agree(ownerCookie);
    // An agreement to other wording does not count.
    expect((await decide(memberCookie, 'granted', 'group-0')).status).toBe(201);
    const owner = await connect(group.id, ownerCookie);
    const member = await connect(group.id, memberCookie);
    await owner.room.next((rows) => rows.length === 2);
    member.socket.send(POSITION);
    // Leave time for the refused message, then have the owner share: that state must not carry Ravi's.
    await new Promise((resolve) => setTimeout(resolve, 100));
    owner.socket.send(POSITION);
    const rows = await member.room.next(shares('Asha'));
    expect(shares('Ravi')(rows)).toBe(false);
    owner.socket.close(1000, 'done');
    member.socket.close(1000, 'done');
  });

  it('applies a new agreement and a withdrawal to an open connection at once', async () => {
    const { group, ownerCookie, memberCookie } = await pair('withdraw');
    const owner = await connect(group.id, ownerCookie);
    const member = await connect(group.id, memberCookie);
    await owner.room.next((rows) => rows.length === 2);
    await agree(memberCookie);
    member.socket.send(POSITION);
    await owner.room.next(shares('Ravi'));

    const watcher = await connect(group.id, ownerCookie);
    await watcher.room.next(shares('Ravi'));
    expect((await decide(memberCookie, 'withdrawn')).status).toBe(201);
    await watcher.room.next(raviHidden);

    // Still refused on a fresh connection.
    const again = await connect(group.id, memberCookie);
    again.socket.send(POSITION);
    await new Promise((resolve) => setTimeout(resolve, 100));
    await agree(ownerCookie);
    owner.socket.send(POSITION);
    const rows = await again.room.next(shares('Asha'));
    expect(shares('Ravi')(rows)).toBe(false);
    for (const peer of [owner, watcher, member, again]) peer.socket.close(1000, 'done');
  });
});

describe('owner leaving', () => {
  async function rolesFor(cookie: string, groupId: string) {
    const response = await call(`/api/v1/groups/${groupId}/members`, {
      headers: { Cookie: cookie },
    });
    const body: { members: { name: string; role: string }[] } = await response.json();
    return body.members.map((m) => `${m.name}:${m.role}`);
  }

  async function trio(tag: string) {
    const ownerCookie = await signIn(`owner-${tag}`, 'Asha Rao');
    const firstCookie = await signIn(`first-${tag}`, 'Ravi Kumar');
    const secondCookie = await signIn(`second-${tag}`, 'Sita Devi');
    const group = await createGroup(ownerCookie);
    await post('/api/v1/groups/join', { code: group.joinCode }, firstCookie);
    await post('/api/v1/groups/join', { code: group.joinCode }, secondCookie);
    return { group, ownerCookie, firstCookie, secondCookie };
  }

  it('passes the group to the member who joined first, who can then manage it', async () => {
    const { group, ownerCookie, firstCookie, secondCookie } = await trio('handover');
    const first = await connect(group.id, firstCookie);
    expect((await post(`/api/v1/groups/${group.id}/leave`, {}, ownerCookie)).status).toBe(204);
    await first.room.next((rows) => rows.some((row) => row.you && row.role === 'owner'));
    expect(await rolesFor(secondCookie, group.id)).toEqual(['Ravi:owner', 'Sita:member']);
    const rename = `/api/v1/groups/${group.id}/rename`;
    expect((await post(rename, { name: freshName() }, secondCookie)).status).toBe(404);
    expect((await post(rename, { name: freshName() }, firstCookie)).status).toBe(204);
    first.socket.close(1000, 'done');
  });

  it('does the same when the owner erases their account', async () => {
    const { group, ownerCookie, secondCookie } = await trio('erase');
    const erased = await call('/api/v1/me', {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(erased.status).toBe(200);
    expect(await rolesFor(secondCookie, group.id)).toEqual(['Ravi:owner', 'Sita:member']);
  });

  it('keeps the owner when an ordinary member leaves', async () => {
    const { group, ownerCookie, firstCookie } = await trio('memberleaves');
    await post(`/api/v1/groups/${group.id}/leave`, {}, firstCookie);
    expect(await rolesFor(ownerCookie, group.id)).toEqual(['Asha:owner', 'Sita:member']);
  });
});

describe('one group per person and Explore', () => {
  const get = (path: string, cookie: string) =>
    call(path, { headers: { Origin: ORIGIN, Cookie: cookie } });

  it('refuses a second group, created or joined', async () => {
    const cookie = await signIn('single-owner', 'Asha Rao');
    await createGroup(cookie);
    expect((await post('/api/v1/groups', { name: freshName() }, cookie)).status).toBe(409);
    const other = await createGroup(await signIn('single-other', 'Ravi K'));
    expect((await post('/api/v1/groups/join', { code: other.joinCode }, cookie)).status).toBe(409);
  });

  it('finds a group by name start or id, and the leader approves a request', async () => {
    const owner = await signIn('explore-owner', 'Asha Rao');
    const name = freshName();
    const created = await post('/api/v1/groups', { name }, owner);
    const group: { id: string } = await created.json();
    const seeker = await signIn('explore-seeker', 'Sita Devi');

    expect((await get('/api/v1/groups/find?q=Te', seeker)).status).toBe(400);
    const byName = await get(`/api/v1/groups/find?q=${name.toLowerCase()}`, seeker);
    const named: { groups: { id: string; requested: boolean }[] } = await byName.json();
    expect(named.groups.some((g) => g.id === group.id)).toBe(true);
    const byId = await get(`/api/v1/groups/find?q=${group.id}`, seeker);
    const idHit: { groups: { name: string }[] } = await byId.json();
    expect(idHit.groups.map((g) => g.name)).toEqual([name]);

    expect((await post(`/api/v1/groups/${group.id}/request`, {}, seeker)).status).toBe(204);
    const listed = await get(`/api/v1/groups/${group.id}/requests`, owner);
    const pending: { requests: { id: string; name: string }[] } = await listed.json();
    expect(pending.requests.map((r) => r.name)).toEqual(['Sita']);
    // Only the leader sees requests.
    expect((await get(`/api/v1/groups/${group.id}/requests`, seeker)).status).toBe(404);

    const handle = pending.requests[0]?.id;
    const decide = `/api/v1/groups/${group.id}/decide`;
    expect((await post(decide, { member: handle, approve: true }, seeker)).status).toBe(404);
    expect((await post(decide, { member: handle, approve: true }, owner)).status).toBe(204);
    const mine = await get('/api/v1/groups', seeker);
    const body: { groups: { id: string }[] } = await mine.json();
    expect(body.groups.map((g) => g.id)).toEqual([group.id]);
  });
});
