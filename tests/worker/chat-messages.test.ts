import { env } from 'cloudflare:test';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import core from '../../migrations/0002_backend_core.sql?raw';
import groupName from '../../migrations/0004_group_name.sql?raw';
import groupBlock from '../../migrations/0005_group_block.sql?raw';
import groupRequest from '../../migrations/0016_group_request.sql?raw';
import partners from '../../migrations/0007_partners.sql?raw';
import memberName from '../../migrations/0009_member_name.sql?raw';
import partnerPush from '../../migrations/0010_partner_push.sql?raw';
import blockName from '../../migrations/0013_group_block_name.sql?raw';
import businessPartners from '../../migrations/0014_business_partners.sql?raw';
import codeVersion from '../../migrations/0012_group_code_version.sql?raw';
import groupNotice from '../../migrations/0015_group_notice.sql?raw';
import chatRooms from '../../migrations/0019_chat_rooms.sql?raw';
import chatMessages from '../../migrations/0020_chat_messages.sql?raw';
import { ROOM_PLACES } from '../../src/content/roomPlaces';
import { sha256Hex } from '../../src/db/ids';
import { d1Repository } from '../../src/db/repository';
import worker, { type Env } from '../../src/index';
import { createSessionToken, pseudonymFor, SESSION_COOKIE } from '../../src/security/session';

/** Typed chat, reports and lockouts in rooms (ADR 0025 amendment). */
const SECRET = 'test-secret-value-that-is-long-enough-0123456789';
const DB = (env as unknown as { DB: D1Database }).DB;
const ORIGIN = 'https://example.test';
const ENABLED: Env = {
  DB,
  SESSION_SECRET: SECRET,
  FLAG_GROUPS: 'enabled',
  FLAG_CHAT_ROOMS: 'enabled',
  FLAG_CHAT_MESSAGES: 'enabled',
};

beforeAll(async () => {
  const migration = [
    core,
    groupName,
    groupBlock,
    groupRequest,
    partners,
    memberName,
    partnerPush,
    codeVersion,
    blockName,
    businessPartners,
    groupNotice,
    chatRooms,
    chatMessages,
  ];
  for (const statement of migration.join('\n\n').split(/;\s*\n\s*\n/)) {
    const sql = statement.replaceAll(/^--.*$/gm, '').trim();
    if (sql !== '') await DB.prepare(sql).run();
  }
});

let counter = 0;

beforeEach(async () => {
  for (const table of [
    'chat_message',
    'chat_report',
    'chat_case',
    'chat_room_member',
    'chat_room',
  ]) {
    await DB.prepare(`DELETE FROM ${table}`).run();
  }
});

function call(path: string, init: RequestInit = {}, e: Env = ENABLED): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('CF-Connecting-IP', `198.51.100.${String(++counter % 250)}`);
  return worker.fetch(new Request(`${ORIGIN}${path}`, { ...init, headers }), e);
}

function post(path: string, body: unknown, cookie: string, e: Env = ENABLED): Promise<Response> {
  return call(
    path,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: cookie },
      body: JSON.stringify(body),
    },
    e,
  );
}

async function signIn(name: string): Promise<{ cookie: string; subject: string }> {
  const now = Math.floor(Date.now() / 1000);
  const sub = `${name}-${crypto.randomUUID()}`;
  const sid = `sid-${sub}`;
  const subject = await pseudonymFor(sub, SECRET);
  await d1Repository(DB).createSession({
    idHash: await sha256Hex(sid),
    subjectRef: subject,
    createdAt: new Date(now * 1000).toISOString(),
    expiresAt: new Date((now + 3600) * 1000).toISOString(),
  });
  const token = await createSessionToken({ sub, name }, SECRET, now, sid);
  return { cookie: `${SESSION_COOKIE}=${token}`, subject };
}

type Person = Awaited<ReturnType<typeof signIn>>;

const agree = (who: Person, decision = 'granted') =>
  post(
    '/api/v1/me/consents',
    { purposeId: 'rooms', noticeVersion: 'room-2', locale: 'en', decision },
    who.cookie,
  );

/** A signed-in person who has agreed to the rooms wording. */
async function person(name = 'Asha'): Promise<Person> {
  const who = await signIn(name);
  expect((await agree(who)).status).toBe(201);
  return who;
}

const join = (who: Person, anchorId = 'hyderabad') =>
  post('/api/v1/rooms/join', { theme: 'carpool', anchorKind: 'place', anchorId }, who.cookie);

const send = (who: Person, text: string, replyTo?: string) =>
  post(
    '/api/v1/rooms/messages',
    { text, ...(replyTo === undefined ? {} : { replyTo }) },
    who.cookie,
  );

interface Msg {
  id: string;
  who: string;
  name: string;
  text: string;
  at: string;
  reply: { id: string; name: string; text: string } | null;
}
interface Feed {
  me: string;
  members: { who: string; name: string }[];
  messages: Msg[];
}
async function feed(who: Person, query = ''): Promise<Feed> {
  const res = await call(`/api/v1/rooms/messages${query}`, { headers: { Cookie: who.cookie } });
  expect(res.status).toBe(200);
  return res.json();
}
const report = (who: Person, target: string, reason = 'abuse') =>
  post('/api/v1/rooms/report', { who: target, reason }, who.cookie);

/** A room of `n` people who have agreed and joined the same place, one place per call. */
async function room(n: number): Promise<Person[]> {
  const place = ROOM_PLACES[counter % ROOM_PLACES.length] ?? 'hyderabad';
  const people: Person[] = [];
  for (let i = 0; i < n; i++) {
    const who = await person(`Pilgrim${String(i)}`);
    expect((await join(who, place)).status).toBe(201);
    people.push(who);
  }
  return people;
}

describe('chat switches', () => {
  it('answers 404 for messages and reports unless FLAG_CHAT_MESSAGES is exactly enabled', async () => {
    const [a] = await room(1);
    const off: Env = { ...ENABLED, FLAG_CHAT_MESSAGES: 'true' };
    const res = await call('/api/v1/rooms/messages', { headers: { Cookie: a?.cookie ?? '' } }, off);
    expect(res.status).toBe(404);
    expect(
      (
        await post(
          '/api/v1/rooms/report',
          { who: 'a'.repeat(12), reason: 'abuse' },
          a?.cookie ?? '',
          off,
        )
      ).status,
    ).toBe(404);
  });

  it('tells the app whether chat is on', async () => {
    const [a] = await room(1);
    const res = await call('/api/v1/rooms', { headers: { Cookie: a?.cookie ?? '' } });
    expect((await res.json<{ chat: boolean }>()).chat).toBe(true);
  });
});

describe('chat messages', () => {
  it('needs the current agreement (room-2), not an older one', async () => {
    const who = await signIn('Old');
    await post(
      '/api/v1/me/consents',
      { purposeId: 'rooms', noticeVersion: 'room-1', locale: 'en', decision: 'granted' },
      who.cookie,
    );
    expect((await join(who)).status).toBe(403);
    await agree(who);
    expect((await join(who)).status).toBe(201);
    await post(
      '/api/v1/me/consents',
      { purposeId: 'rooms', noticeVersion: 'room-2', locale: 'en', decision: 'withdrawn' },
      who.cookie,
    );
    expect((await send(who, 'hello')).status).toBe(403);
  });

  it('needs a room, and a sign-in', async () => {
    const lone = await person('Lone');
    expect((await send(lone, 'hello')).status).toBe(409);
    const res = await call('/api/v1/rooms/messages');
    expect(res.status).toBe(401);
  });

  it('lets room mates read and reply, and shows nothing that identifies anyone', async () => {
    const [a, b] = await room(2);
    const sent = await send(a as Person, 'Leaving at 6 from Hyderabad');
    expect(sent.status).toBe(201);
    const first = (await sent.json<{ message: Msg }>()).message;
    const answer = await send(b as Person, 'Two seats for me', first.id);
    expect(answer.status).toBe(201);
    const seen = await feed(b as Person);
    expect(seen.messages.map((m) => m.text)).toEqual([
      'Leaving at 6 from Hyderabad',
      'Two seats for me',
    ]);
    expect(seen.messages[1]?.reply).toEqual({
      id: first.id,
      name: 'Pilgrim0',
      text: 'Leaving at 6 from Hyderabad',
    });
    expect(seen.members.map((m) => m.name).sort()).toEqual(['Pilgrim0', 'Pilgrim1']);
    const raw = JSON.stringify(seen);
    expect(raw).not.toContain((a as Person).subject);
    expect(raw).not.toContain((b as Person).subject);
    // The same person has the same short code in the list and on their messages.
    expect(seen.messages[0]?.who).toBe(seen.members.find((m) => m.name === 'Pilgrim0')?.who);
    expect(seen.me).toBe(seen.members.find((m) => m.name === 'Pilgrim1')?.who);
  });

  it('shows a room only to its members', async () => {
    const [a] = await room(1);
    await send(a as Person, 'Only for us');
    const other = await room(1);
    const seen = await feed(other[0] as Person);
    expect(seen.messages.map((m) => m.text)).not.toContain('Only for us');
  });

  it('reads only what is newer than the last read', async () => {
    const [a, b] = await room(2);
    const one = (await (await send(a as Person, 'one')).json<{ message: Msg }>()).message;
    await new Promise((r) => setTimeout(r, 3100));
    await send(b as Person, 'two');
    const later = await feed(a as Person, `?since=${encodeURIComponent(one.at)}`);
    expect(later.messages.map((m) => m.text)).toEqual(['two']);
    expect(
      (
        await call('/api/v1/rooms/messages?since=yesterday', {
          headers: { Cookie: (a as Person).cookie },
        })
      ).status,
    ).toBe(400);
  });

  it('refuses links, phone numbers, e-mail, block-listed words and long lines without saying why', async () => {
    const [a] = await room(1);
    const person0 = a as Person;
    for (const text of [
      'see www.example.com',
      'call 98480 12345',
      'mail me a@b.in',
      'you are a b i t c h',
      'x'.repeat(301),
      '',
    ]) {
      const res = await send(person0, text);
      expect(res.status, text).toBe(400);
      expect(JSON.stringify(await res.json())).not.toMatch(/link|phone|word|list/i);
    }
    expect((await send(person0, 'Nice ghat, see you at 6')).status).toBe(201);
  });

  it('slows down a person who sends again within three seconds', async () => {
    const [a] = await room(1);
    expect((await send(a as Person, 'first')).status).toBe(201);
    const res = await send(a as Person, 'second');
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('3');
  });

  it('refuses a reply to a message from another room', async () => {
    const [a] = await room(1);
    const [c] = await room(1);
    const foreign = (await (await send(c as Person, 'elsewhere')).json<{ message: Msg }>()).message;
    expect((await send(a as Person, 'hi', foreign.id)).status).toBe(400);
    expect((await send(a as Person, 'hi', 'not-an-id')).status).toBe(400);
  });
});

describe('reports and lockouts', () => {
  it('removes a person after three different reporters, locks them and opens a case', async () => {
    const people = await room(5);
    const [a, b, c, d, bad] = people as [Person, Person, Person, Person, Person];
    const seen = await feed(a);
    const target = seen.members.find((m) => m.name === 'Pilgrim4')?.who ?? '';
    expect((await report(a, target)).status).toBe(201);
    expect((await report(b, target, 'vulgar')).status).toBe(201);
    // A second report from the same person does not count.
    expect(await (await report(b, target)).json()).toEqual({ status: 'duplicate' });
    let still = await feed(c);
    expect(still.members.map((m) => m.name)).toContain('Pilgrim4');
    const third = await report(c, target, 'abuse');
    expect(await third.json()).toEqual({ status: 'received' });
    still = await feed(d);
    expect(still.members.map((m) => m.name)).not.toContain('Pilgrim4');
    // Out of the room, locked for chat and for joining.
    expect((await send(bad, 'hello')).status).toBe(403);
    expect((await join(bad)).status).toBe(403);
    const cases = await DB.prepare(
      'SELECT status, reports, target_name FROM chat_case WHERE target_ref = ?',
    )
      .bind(bad.subject)
      .all<{ status: string; reports: number; target_name: string }>();
    expect(cases.results).toEqual([{ status: 'locked', reports: 3, target_name: 'Pilgrim4' }]);
  });

  it('lifts the 24-hour lock but keeps a ban', async () => {
    const repo = d1Repository(DB);
    const who = await signIn('Lock');
    const now = Date.now();
    const iso = (ms: number) => new Date(ms).toISOString();
    await DB.prepare(
      `INSERT INTO chat_case (id, target_ref, target_name, room_id, room_label, reports, reasons, status, opened_at, lock_until, purge_at)
       VALUES ('c1', ?, 'Lock', 'r', 'carpool place:x #1', 3, 'abuse 3', 'locked', ?, ?, ?)`,
    )
      .bind(who.subject, iso(now), iso(now + 86_400_000), iso(now + 90 * 86_400_000))
      .run();
    expect(await repo.chatLocked(who.subject, iso(now + 3_600_000))).toBe(true);
    expect(await repo.chatLocked(who.subject, iso(now + 90_000_000))).toBe(false);
    await DB.prepare("UPDATE chat_case SET status = 'banned' WHERE id = 'c1'").run();
    expect(await repo.chatLocked(who.subject, iso(now + 90_000_000))).toBe(true);
    await DB.prepare("UPDATE chat_case SET status = 'revoked' WHERE id = 'c1'").run();
    expect(await repo.chatLocked(who.subject, iso(now))).toBe(false);
  });

  it('refuses reports about yourself, strangers or outside the room', async () => {
    const [a, b] = await room(2);
    const outsider = (await room(1))[0] as Person;
    const seen = await feed(a as Person);
    expect((await report(a as Person, seen.me)).status).toBe(400);
    expect((await report(a as Person, 'f'.repeat(12))).status).toBe(400);
    const targetOutside = (await feed(outsider)).me;
    expect((await report(b as Person, targetOutside)).status).toBe(400);
    expect(
      (await post('/api/v1/rooms/report', { who: seen.me, reason: 'rude' }, (b as Person).cookie))
        .status,
    ).toBe(400);
    expect(
      (await post('/api/v1/rooms/report', { who: seen.me }, (b as Person).cookie)).status,
    ).toBe(400);
  });

  it('never tells a reporter how many reports a person has', async () => {
    const [a, b] = await room(2);
    const target = (await feed(b as Person)).me;
    const res = await report(a as Person, target);
    expect(await res.json()).toEqual({ status: 'received' });
  });

  it('limits a person to ten reports a day', async () => {
    const [a, b] = await room(2);
    const now = new Date().toISOString();
    for (let i = 0; i < 10; i++) {
      await DB.prepare(
        `INSERT INTO chat_report (id, room_id, reporter_ref, target_ref, reason, created_at, purge_at)
         VALUES (?, 'x', ?, ?, 'spam', ?, ?)`,
      )
        .bind(
          `rp${String(i)}-${crypto.randomUUID()}`,
          (a as Person).subject,
          `t${String(i)}`,
          now,
          now,
        )
        .run();
    }
    const target = (await feed(b as Person)).me;
    expect((await report(a as Person, target)).status).toBe(429);
  });
});

describe('retention and erasure', () => {
  it(
    'stamps messages with the owner purge date, or 30 days, and deletes them at that date',
    { timeout: 30_000 },
    async () => {
      const [a] = await room(1);
      const custom = new Date(Date.now() + 120 * 86_400_000).toISOString();
      const dated: Env = { ...ENABLED, ROOM_MESSAGES_PURGE_AT: custom };
      const res = await post(
        '/api/v1/rooms/messages',
        { text: 'dated' },
        (a as Person).cookie,
        dated,
      );
      expect(res.status).toBe(201);
      const row = await DB.prepare("SELECT purge_at FROM chat_message WHERE body = 'dated'").first<{
        purge_at: string;
      }>();
      expect(row?.purge_at).toBe(custom);
      await new Promise((r) => setTimeout(r, 3100));
      await send(a as Person, 'default');
      const def = await DB.prepare(
        "SELECT purge_at, created_at FROM chat_message WHERE body = 'default'",
      ).first<{ purge_at: string; created_at: string }>();
      const days =
        (Date.parse(def?.purge_at ?? '') - Date.parse(def?.created_at ?? '')) / 86_400_000;
      expect(Math.round(days)).toBe(30);
      // A mistyped date in the past is ignored, never used to wipe evidence at once.
      await new Promise((r) => setTimeout(r, 3100));
      const past: Env = { ...ENABLED, ROOM_MESSAGES_PURGE_AT: '2020-01-01' };
      await post('/api/v1/rooms/messages', { text: 'past' }, (a as Person).cookie, past);
      const kept = await DB.prepare("SELECT purge_at FROM chat_message WHERE body = 'past'").first<{
        purge_at: string;
      }>();
      expect(Date.parse(kept?.purge_at ?? '')).toBeGreaterThan(Date.now());
      const repo = d1Repository(DB);
      const removed = await repo.purgeChat(new Date(Date.parse(custom) + 1000).toISOString());
      expect(removed).toBeGreaterThanOrEqual(3);
      const left = await DB.prepare('SELECT COUNT(*) AS n FROM chat_message').first<{
        n: number;
      }>();
      expect(left?.n).toBe(0);
    },
  );

  it('erases a person’s messages and reports, and keeps a ban reference', async () => {
    const [a, b] = await room(2);
    await send(a as Person, 'to be erased');
    const target = (await feed(a as Person)).me;
    await report(b as Person, target);
    await DB.prepare(
      `INSERT INTO chat_case (id, target_ref, target_name, room_id, room_label, reports, reasons, status, opened_at, lock_until, purge_at)
       VALUES (?, ?, 'x', 'r', 'l', 3, 'abuse 3', 'banned', ?, ?, ?)`,
    )
      .bind(
        `case-${crypto.randomUUID()}`,
        (a as Person).subject,
        new Date().toISOString(),
        new Date().toISOString(),
        new Date(Date.now() + 86_400_000).toISOString(),
      )
      .run();
    await d1Repository(DB).eraseSubject((a as Person).subject);
    const messages = await DB.prepare('SELECT COUNT(*) AS n FROM chat_message WHERE sender_ref = ?')
      .bind((a as Person).subject)
      .first<{ n: number }>();
    expect(messages?.n).toBe(0);
    expect(await d1Repository(DB).chatLocked((a as Person).subject, new Date().toISOString())).toBe(
      true,
    );
    await d1Repository(DB).eraseSubject((b as Person).subject);
    const reports = await DB.prepare('SELECT COUNT(*) AS n FROM chat_report WHERE reporter_ref = ?')
      .bind((b as Person).subject)
      .first<{ n: number }>();
    expect(reports?.n).toBe(0);
  });
});
