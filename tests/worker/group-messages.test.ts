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
import { sha256Hex } from '../../src/db/ids';
import { d1Repository, MAX_GROUP_NOTICES, NOTICES_PER_HOUR } from '../../src/db/repository';
import worker, { type Env } from '../../src/index';
import { createSessionToken, pseudonymFor, SESSION_COOKIE } from '../../src/security/session';

/** Ready-made group messages (ADR 0023): five choices, members only, gone after a day. */
const SECRET = 'test-secret-value-that-is-long-enough-0123456789';
const DB = (env as unknown as { DB: D1Database }).DB;
const ORIGIN = 'https://example.test';
const GHAT = 'kotilingala-revu';
const ENABLED: Env = {
  DB,
  SESSION_SECRET: SECRET,
  FLAG_GROUPS: 'enabled',
  FLAG_GROUP_MESSAGES: 'enabled',
};

beforeAll(async () => {
  // The partner tables are here because erasing an account clears them too.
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

/** A fresh group with an owner (Asha) and one member (Ravi). */
async function group(): Promise<{ id: string; owner: Person; guest: Person; path: string }> {
  const owner = await signIn('Asha');
  const guest = await signIn('Ravi');
  const name = `Msg${String(++counter)}`;
  const made = await (
    await post('/api/v1/groups', { name }, owner.cookie)
  ).json<{ id: string; joinCode: string }>();
  await post('/api/v1/groups/join', { code: made.joinCode }, guest.cookie);
  return { id: made.id, owner, guest, path: `/api/v1/groups/${made.id}/notices` };
}

const send = (path: string, who: Person, kind: string, ghatId: string | null = null) =>
  post(path, { kind, ghatId }, who.cookie);

async function list(path: string, who: Person) {
  const res = await call(path, { headers: { Cookie: who.cookie } });
  expect(res.status).toBe(200);
  const body = await res.json<{
    notices: { id: string; kind: string; ghatId: string | null; from: string; you: boolean }[];
  }>();
  return body.notices;
}

/** Moves every stored message into the past, so the 30 second wait is over. */
async function age(seconds: number): Promise<void> {
  await DB.prepare('UPDATE group_notice SET created_at = ?')
    .bind(new Date(Date.now() - seconds * 1000).toISOString())
    .run();
}

async function stored(groupId: string): Promise<number> {
  const row = await DB.prepare('SELECT COUNT(*) AS n FROM group_notice WHERE group_id = ?')
    .bind(groupId)
    .first<{ n: number }>();
  return row?.n ?? -1;
}

describe('group messages', () => {
  it('shows a member’s message to the group with their first name and no identifier', async () => {
    const g = await group();
    expect((await send(g.path, g.guest, 'meet', GHAT)).status).toBe(201);
    const seen = await list(g.path, g.owner);
    expect(seen).toMatchObject([{ kind: 'meet', ghatId: GHAT, from: 'Ravi', you: false }]);
    expect(JSON.stringify(seen)).not.toContain(g.guest.subject);
    expect((await list(g.path, g.guest))[0]?.you).toBe(true);
  });

  it('accepts only the five kinds, with a published ghat where one is allowed', async () => {
    const g = await group();
    const bad: unknown[] = [
      { kind: 'hello', ghatId: null },
      { kind: 'meet', ghatId: null },
      { kind: 'meet', ghatId: 'call me on 9999999999' },
      { kind: 'meet', ghatId: 'no-such-ghat' },
      { kind: 'safe', ghatId: GHAT },
      { kind: 'where', ghatId: GHAT },
      { kind: 'safe' },
      { kind: 'safe', ghatId: null, text: 'hi' },
      { kind: 'lost', ghatId: null, lat: 17, lng: 81.7 },
    ];
    for (const body of bad) {
      expect((await post(g.path, body, g.guest.cookie)).status, JSON.stringify(body)).toBe(400);
    }
    expect(await stored(g.id)).toBe(0);
    expect((await send(g.path, g.guest, 'lost')).status).toBe(201);
    await age(60);
    expect((await send(g.path, g.guest, 'lost', GHAT)).status).toBe(201);
  });

  it('answers a stranger and an unknown group the same way', async () => {
    const g = await group();
    const stranger = await signIn('Mallory');
    const unknown = `/api/v1/groups/${'a'.repeat(26)}/notices`;
    for (const path of [g.path, unknown]) {
      expect((await call(path, { headers: { Cookie: stranger.cookie } })).status).toBe(404);
      expect((await send(path, stranger, 'safe')).status).toBe(404);
    }
    expect((await call(g.path)).status).toBe(401);
    expect(await stored(g.id)).toBe(0);
  });

  it('refuses a post from another origin', async () => {
    const g = await group();
    const res = await call(g.path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil.test',
        Cookie: g.guest.cookie,
      },
      body: JSON.stringify({ kind: 'safe', ghatId: null }),
    });
    expect(res.status).toBe(403);
  });

  it('is absent unless its own flag and the groups flag are both on', async () => {
    const g = await group();
    for (const e of [
      { DB, SESSION_SECRET: SECRET, FLAG_GROUPS: 'enabled' },
      { DB, SESSION_SECRET: SECRET, FLAG_GROUPS: 'enabled', FLAG_GROUP_MESSAGES: 'true' },
      { DB, SESSION_SECRET: SECRET, FLAG_GROUP_MESSAGES: 'enabled' },
    ] satisfies Env[]) {
      const res = await call(g.path, { headers: { Cookie: g.guest.cookie } }, e);
      expect(res.status).toBe(404);
    }
  });

  it('makes one person wait 30 seconds and stops at 20 an hour', async () => {
    const g = await group();
    expect((await send(g.path, g.guest, 'safe')).status).toBe(201);
    const second = await send(g.path, g.guest, 'wait');
    expect(second.status).toBe(429);
    expect(second.headers.get('Retry-After')).toBe('30');
    // The wait is per person, not per group.
    expect((await send(g.path, g.owner, 'where')).status).toBe(201);
    for (let n = 1; n < NOTICES_PER_HOUR; n += 1) {
      await age(60);
      expect((await send(g.path, g.guest, 'safe')).status).toBe(201);
    }
    await age(60);
    expect((await send(g.path, g.guest, 'safe')).status).toBe(429);
  });

  it(`keeps at most ${String(MAX_GROUP_NOTICES)} messages for a group`, async () => {
    const g = await group();
    for (let n = 0; n < MAX_GROUP_NOTICES; n += 1) {
      await DB.prepare(
        `INSERT INTO group_notice (id, group_id, sender_ref, kind, created_at, expires_at)
         VALUES (?, ?, ?, 'safe', '2026-01-01T00:00:00.000Z', '2099-01-01T00:00:00.000Z')`,
      )
        .bind(`old-${g.id}-${String(n)}`, g.id, g.owner.subject)
        .run();
    }
    expect((await send(g.path, g.guest, 'wait')).status).toBe(201);
    expect(await stored(g.id)).toBe(MAX_GROUP_NOTICES);
    expect((await list(g.path, g.owner))[0]?.kind).toBe('wait');
  });

  it('hides a message after its day and the sweep deletes it', async () => {
    const g = await group();
    await send(g.path, g.guest, 'safe');
    const row = await DB.prepare(
      'SELECT created_at, expires_at FROM group_notice WHERE group_id = ?',
    )
      .bind(g.id)
      .first<{ created_at: string; expires_at: string }>();
    expect(Date.parse(row?.expires_at ?? '') - Date.parse(row?.created_at ?? '')).toBe(
      24 * 60 * 60 * 1000,
    );
    await DB.prepare("UPDATE group_notice SET expires_at = '2026-01-01T00:00:00.000Z'").run();
    expect(await list(g.path, g.owner)).toEqual([]);
    await worker.scheduled({ cron: '*/15 * * * *', scheduledTime: Date.now() } as never, ENABLED);
    expect(await stored(g.id)).toBe(0);
  });

  it('deletes a person’s messages when they leave, and leaving still works', async () => {
    const g = await group();
    await send(g.path, g.guest, 'safe');
    await send(g.path, g.owner, 'where');
    expect((await post(`/api/v1/groups/${g.id}/leave`, {}, g.guest.cookie)).status).toBe(204);
    expect((await list(g.path, g.owner)).map((n) => n.kind)).toEqual(['where']);
    expect(await stored(g.id)).toBe(1);
    expect((await call(g.path, { headers: { Cookie: g.guest.cookie } })).status).toBe(404);
  });

  it('deletes them when the person is removed', async () => {
    const g = await group();
    await send(g.path, g.guest, 'safe');
    const roster = await (
      await call(`/api/v1/groups/${g.id}/members`, { headers: { Cookie: g.owner.cookie } })
    ).json<{ members: { id: string; you: boolean }[] }>();
    const handle = roster.members.find((m) => !m.you)?.id;
    const res = await post(`/api/v1/groups/${g.id}/remove`, { member: handle }, g.owner.cookie);
    expect(res.status).toBe(204);
    expect(await stored(g.id)).toBe(0);
  });

  it('deletes them when the account is erased or the group ends', async () => {
    const g = await group();
    await send(g.path, g.guest, 'safe');
    await send(g.path, g.owner, 'where');
    const erased = await call('/api/v1/me', {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: g.guest.cookie },
    });
    expect(erased.status).toBe(200);
    expect(await stored(g.id)).toBe(1);
    await d1Repository(DB).purgeEndedGroups('2099-01-01T00:00:00.000Z');
    expect(await stored(g.id)).toBe(0);
  });

  it('has no column that could hold typed text or a position', async () => {
    const result = await DB.prepare('PRAGMA table_info(group_notice)').all<{ name: string }>();
    expect(result.results.map((c) => c.name)).toEqual([
      'id',
      'group_id',
      'sender_ref',
      'kind',
      'ghat_id',
      'created_at',
      'expires_at',
    ]);
  });
});
