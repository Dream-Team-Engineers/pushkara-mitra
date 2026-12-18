import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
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
import { ROOM_CAPACITY, ROOM_PLACES } from '../../src/content/roomPlaces';
import { sha256Hex } from '../../src/db/ids';
import { d1Repository } from '../../src/db/repository';
import worker, { type Env } from '../../src/index';
import { createSessionToken, pseudonymFor, SESSION_COOKIE } from '../../src/security/session';

/** Chat rooms (ADR 0025): the directory and the one-room rule. Fixed names, 25 places, no typed text. */
const SECRET = 'test-secret-value-that-is-long-enough-0123456789';
const DB = (env as unknown as { DB: D1Database }).DB;
const ORIGIN = 'https://example.test';
const GHAT = 'kotilingala-revu';
const ENABLED: Env = {
  DB,
  SESSION_SECRET: SECRET,
  FLAG_GROUPS: 'enabled',
  FLAG_CHAT_ROOMS: 'enabled',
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

const join = (who: Person, anchorKind = 'place', anchorId = 'hyderabad', theme = 'carpool') =>
  post('/api/v1/rooms/join', { theme, anchorKind, anchorId }, who.cookie);

interface Room {
  id: string;
  code?: string;
  theme: string;
  anchorKind: string;
  anchorId: string;
  seq: number;
  members: number;
}
async function directory(who: Person, query = ''): Promise<{ mine: Room | null; rooms: Room[] }> {
  const res = await call(`/api/v1/rooms${query}`, { headers: { Cookie: who.cookie } });
  expect(res.status).toBe(200);
  return res.json();
}

describe('switches and sign-in', () => {
  it('answers 404 unless both FLAG_GROUPS and FLAG_CHAT_ROOMS are exactly enabled', async () => {
    const who = await signIn('Asha');
    for (const e of [
      { DB, SESSION_SECRET: SECRET, FLAG_GROUPS: 'enabled' },
      { DB, SESSION_SECRET: SECRET, FLAG_CHAT_ROOMS: 'enabled' },
      { DB, SESSION_SECRET: SECRET, FLAG_GROUPS: 'enabled', FLAG_CHAT_ROOMS: 'true' },
    ] as Env[]) {
      const res = await call('/api/v1/rooms', { headers: { Cookie: who.cookie } }, e);
      expect(res.status).toBe(404);
    }
  });

  it('needs a signed-in person', async () => {
    expect((await call('/api/v1/rooms')).status).toBe(401);
    const res = await call('/api/v1/rooms/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ theme: 'carpool', anchorKind: 'place', anchorId: 'hyderabad' }),
    });
    expect(res.status).toBe(401);
  });
});

describe('agreement and names', () => {
  it('refuses to join until the person has agreed to the rooms wording', async () => {
    const who = await signIn('Ravi');
    const res = await join(who);
    expect(res.status).toBe(403);
    expect((await res.json<{ error: { code: string } }>()).error.code).toBe('AGREEMENT_REQUIRED');
    await agree(who);
    expect((await join(who)).status).toBe(201);
  });

  it('stops letting a person join after they withdraw', async () => {
    const who = await person();
    await agree(who, 'withdrawn');
    expect((await join(who)).status).toBe(403);
  });

  it('accepts only fixed keys: known place, published ghat or the event', async () => {
    const who = await person();
    expect((await join(who, 'place', 'atlantis')).status).toBe(400);
    expect((await join(who, 'ghat', 'not-a-ghat')).status).toBe(400);
    expect((await join(who, 'event', 'something-else')).status).toBe(400);
    expect((await join(who, 'place', 'hyderabad', 'chatter')).status).toBe(400);
    expect((await join(who, 'other', 'hyderabad')).status).toBe(400);
    const typed = await post(
      '/api/v1/rooms/join',
      { theme: 'carpool', anchorKind: 'place', anchorId: 'hyderabad', name: 'Call 9999999999' },
      who.cookie,
    );
    expect(typed.status).toBe(400);
    expect((await join(who, 'ghat', GHAT, 'stay')).status).toBe(201);
  });

  it('stores no typed text, message or position column', async () => {
    for (const table of ['chat_room', 'chat_room_member']) {
      const info = await DB.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>();
      for (const column of info.results) {
        expect(column.name).not.toMatch(/message|text|body|note|phone|lat|lng|coord|location/i);
      }
    }
  });
});

describe('one room at a time', () => {
  it('puts a person in one room and shows it as theirs', async () => {
    const who = await person();
    const res = await join(who, 'place', 'vijayawada', 'travel');
    expect(res.status).toBe(201);
    const { room } = await res.json<{ room: Room }>();
    expect(room).toMatchObject({
      theme: 'travel',
      anchorKind: 'place',
      anchorId: 'vijayawada',
      seq: 1,
      members: 1,
    });
    expect((await directory(who)).mine?.id).toBe(room.id);
  });

  it('refuses a second room until the person leaves the first', async () => {
    const who = await person();
    expect((await join(who, 'place', 'guntur', 'travel')).status).toBe(201);
    const second = await join(who, 'ghat', GHAT, 'stay');
    expect(second.status).toBe(409);
    expect((await second.json<{ error: { code: string } }>()).error.code).toBe('ALREADY_IN_ROOM');
    expect((await join(who, 'place', 'guntur', 'travel')).status).toBe(409);
    expect((await post('/api/v1/rooms/leave', {}, who.cookie)).status).toBe(204);
    expect((await join(who, 'ghat', GHAT, 'stay')).status).toBe(201);
  });

  it('answers 404 to leaving when not in a room, and deletes a room when its last person leaves', async () => {
    const who = await person();
    expect((await post('/api/v1/rooms/leave', {}, who.cookie)).status).toBe(404);
    const { room } = await (await join(who, 'place', 'kakinada', 'stay')).json<{ room: Room }>();
    await post('/api/v1/rooms/leave', {}, who.cookie);
    const left = await DB.prepare('SELECT 1 AS n FROM chat_room WHERE id = ?').bind(room.id).all();
    expect(left.results).toHaveLength(0);
  });

  it('lets a double tap through only once', async () => {
    const who = await person();
    const results = await Promise.all([
      join(who, 'place', 'tirupati'),
      join(who, 'place', 'tirupati'),
    ]);
    const statuses = results.map((r) => r.status).sort();
    expect(statuses[0]).toBe(201);
    expect(statuses[1]).toBe(409);
    const rows = await DB.prepare(
      'SELECT COUNT(*) AS n FROM chat_room_member WHERE subject_ref = ?',
    )
      .bind(who.subject)
      .first<{ n: number }>();
    expect(rows?.n).toBe(1);
  });
});

describe('25 places', () => {
  it('fills room 1, then opens room 2 for the next person, and fills gaps first', async () => {
    const place = 'warangal';
    const people: Person[] = [];
    for (let i = 0; i < ROOM_CAPACITY; i += 1) {
      const who = await person(`P${String(i)}`);
      people.push(who);
      expect((await join(who, 'place', place, 'carpool')).status).toBe(201);
    }
    const viewer = people[0] as Person;
    let rooms = (await directory(viewer, '?theme=carpool')).rooms.filter(
      (r) => r.anchorId === place,
    );
    expect(rooms).toHaveLength(1);
    expect(rooms[0]).toMatchObject({ seq: 1, members: ROOM_CAPACITY });

    const next = await person('Next');
    const { room } = await (await join(next, 'place', place, 'carpool')).json<{ room: Room }>();
    expect(room.seq).toBe(2);

    // Someone leaves room 1: the next newcomer takes that place, not a third room.
    await post('/api/v1/rooms/leave', {}, (people[3] as Person).cookie);
    const late = await person('Late');
    const placed = await (await join(late, 'place', place, 'carpool')).json<{ room: Room }>();
    expect(placed.room.seq).toBe(1);
    rooms = (await directory(viewer, '?theme=carpool')).rooms.filter((r) => r.anchorId === place);
    expect(rooms.map((r) => [r.seq, r.members])).toEqual([
      [1, ROOM_CAPACITY],
      [2, 1],
    ]);
  });

  it('never lets two people take the last place', async () => {
    const place = 'chennai';
    for (let i = 0; i < ROOM_CAPACITY - 1; i += 1) {
      await join(await person(`Q${String(i)}`), 'place', place, 'stay');
    }
    const a = await person('A');
    const b = await person('B');
    const [ra, rb] = await Promise.all([
      join(a, 'place', place, 'stay'),
      join(b, 'place', place, 'stay'),
    ]);
    const seqs = (await Promise.all([ra, rb].map((r) => r.json<{ room: Room }>())))
      .map((x) => x.room.seq)
      .sort();
    expect(seqs).toEqual([1, 2]);
    const count = await DB.prepare(
      'SELECT MAX(c) AS most FROM (SELECT COUNT(*) AS c FROM chat_room_member GROUP BY room_id)',
    ).first<{ most: number }>();
    expect(count?.most).toBeLessThanOrEqual(ROOM_CAPACITY);
  });
});

describe('retention and erasure', () => {
  it('ends a place after its time and frees the person to join another room', async () => {
    const who = await person();
    await join(who, 'place', 'bengaluru', 'travel');
    await DB.prepare('UPDATE chat_room_member SET expires_at = ? WHERE subject_ref = ?')
      .bind(new Date(Date.now() - 1000).toISOString(), who.subject)
      .run();
    expect((await directory(who)).mine).toBeNull();
    expect((await join(who, 'place', 'hyderabad', 'carpool')).status).toBe(201);
  });

  it('purges expired places and the rooms they leave empty', async () => {
    const who = await person();
    const { room } = await (
      await join(who, 'place', 'other-india', 'travel')
    ).json<{ room: Room }>();
    await DB.prepare('UPDATE chat_room_member SET expires_at = ? WHERE subject_ref = ?')
      .bind(new Date(Date.now() - 1000).toISOString(), who.subject)
      .run();
    const removed = await d1Repository(DB).purgeExpiredRoomMembers(new Date().toISOString());
    expect(removed).toBeGreaterThanOrEqual(1);
    const left = await DB.prepare('SELECT 1 AS n FROM chat_room WHERE id = ?').bind(room.id).all();
    expect(left.results).toHaveLength(0);
  });

  it('removes the place when the person erases their account', async () => {
    const who = await person();
    const { room } = await (await join(who, 'place', 'rajahmundry', 'stay')).json<{ room: Room }>();
    const res = await call('/api/v1/me', {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: who.cookie },
    });
    expect(res.status).toBeLessThan(300);
    const rows = await DB.prepare('SELECT 1 AS n FROM chat_room_member WHERE subject_ref = ?')
      .bind(who.subject)
      .all();
    expect(rows.results).toHaveLength(0);
    const left = await DB.prepare('SELECT 1 AS n FROM chat_room WHERE id = ?').bind(room.id).all();
    expect(left.results).toHaveLength(0);
  });
});

describe('share code', () => {
  it('gives a member the room code, in the form R plus seven characters, and nobody else', async () => {
    const asha = await person('Asha');
    const { room } = await (
      await join(asha, 'place', 'hyderabad', 'carpool')
    ).json<{ room: Room }>();
    expect(room.code).toMatch(/^R[A-HJKMNP-Z2-9]{7}$/);
    const mine = (await directory(asha)).mine;
    expect(mine?.code).toBe(room.code);
    // A stranger browsing the directory sees the room but never its code.
    const stranger = await person('Stranger');
    const listed = (await directory(stranger)).rooms.find((r) => r.id === room.id);
    expect(listed).toBeDefined();
    expect(listed).not.toHaveProperty('code');
  });

  it('lets a friend join that exact room with the code, in any case and with a dash', async () => {
    const asha = await person('Asha');
    const { room } = await (await join(asha, 'ghat', GHAT, 'stay')).json<{ room: Room }>();
    const code = room.code as string;
    const ravi = await person('Ravi');
    const res = await post(
      '/api/v1/rooms/join',
      { code: `${code.slice(0, 4).toLowerCase()}-${code.slice(4)}` },
      ravi.cookie,
    );
    expect(res.status).toBe(201);
    const joined = (await res.json<{ room: Room }>()).room;
    expect(joined.id).toBe(room.id);
    expect(joined.members).toBe(room.members + 1);
  });

  it('keeps the one-room and agreement rules when joining by code', async () => {
    const asha = await person('Asha');
    const { room } = await (await join(asha, 'place', 'guntur', 'travel')).json<{ room: Room }>();
    const code = room.code as string;
    const stranger = await signIn('NoAgreement');
    const refused = await post('/api/v1/rooms/join', { code }, stranger.cookie);
    expect(refused.status).toBe(403);
    const busy = await person('Busy');
    await join(busy, 'place', 'tirupati', 'stay');
    const second = await post('/api/v1/rooms/join', { code }, busy.cookie);
    expect(second.status).toBe(409);
    expect((await second.json<{ error: { code: string } }>()).error.code).toBe('ALREADY_IN_ROOM');
  });

  it('answers a wrong or malformed code the same way, so codes cannot be probed', async () => {
    const who = await person();
    for (const code of ['RAAAAAAA', 'NOTACODE', '', 'R123', 'GROUP123', 12345]) {
      const res = await post('/api/v1/rooms/join', { code }, who.cookie);
      expect(res.status).toBe(400);
      expect((await res.json<{ error: { code: string } }>()).error.code).toBe('INVALID_CODE');
    }
    const mixed = await post(
      '/api/v1/rooms/join',
      { code: 'RAAAAAAA', theme: 'travel' },
      who.cookie,
    );
    expect(mixed.status).toBe(400);
  });

  it('refuses a full room with ROOM_FULL, even by code', async () => {
    const first = await person('Owner');
    const { room } = await (
      await join(first, 'place', 'visakhapatnam', 'carpool')
    ).json<{ room: Room }>();
    for (let i = 1; i < ROOM_CAPACITY; i += 1) {
      const res = await post(
        '/api/v1/rooms/join',
        { code: room.code },
        (await person(`F${String(i)}`)).cookie,
      );
      expect(res.status).toBe(201);
    }
    const late = await person('Late');
    const res = await post('/api/v1/rooms/join', { code: room.code }, late.cookie);
    expect(res.status).toBe(409);
    expect((await res.json<{ error: { code: string } }>()).error.code).toBe('ROOM_FULL');
    // The newcomer is not left in any room.
    expect((await directory(late)).mine).toBeNull();
  });

  it('gives every room its own code', async () => {
    const codes = new Set<string>();
    for (let i = 0; i < 8; i += 1) {
      const who = await person(`U${String(i)}`);
      const { room } = await (
        await join(who, 'place', 'kakinada', 'travel')
      ).json<{ room: Room }>();
      codes.add(room.code as string);
      await post('/api/v1/rooms/leave', {}, who.cookie);
    }
    // Rooms were emptied and deleted each time, so codes are never reused for a live room.
    expect(codes.size).toBeGreaterThan(1);
  });
});

describe('lists', () => {
  it('has the place list the app shows, with the catch-all last', () => {
    expect(new Set(ROOM_PLACES).size).toBe(ROOM_PLACES.length);
    expect(ROOM_PLACES.at(-1)).toBe('other-india');
  });
});
