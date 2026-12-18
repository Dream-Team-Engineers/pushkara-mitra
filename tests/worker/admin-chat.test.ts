import { env } from 'cloudflare:test';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import chatMessages from '../../migrations/0020_chat_messages.sql?raw';
import { handleAdmin, type AdminEnv } from '../../src/admin/index';
import type { KeyLookup } from '../../src/security/accessJwt';

/** Admin Chat tab (ADR 0025 amendment). Synthetic keys, staff and cases only. */
const DB = (env as unknown as { DB: D1Database }).DB;
const ISSUER = 'https://synthetic-team.cloudflareaccess.com';
const AUD = 'synthetic-admin-aud';
const NOW_MS = Date.parse('2026-12-11T12:00:00Z');
const NOW = Math.floor(NOW_MS / 1000);
const ORIGIN = 'https://admin.example.test';

function b64url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const encodeJson = (value: unknown) => b64url(new TextEncoder().encode(JSON.stringify(value)));

let privateKey: CryptoKey;
let lookupKey: KeyLookup;

async function token(sub = 'synthetic-staff-1'): Promise<string> {
  const head = encodeJson({ alg: 'RS256', typ: 'JWT', kid: 'k1' });
  const body = encodeJson({ iss: ISSUER, aud: [AUD], sub, iat: NOW, exp: NOW + 600 });
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    privateKey,
    new TextEncoder().encode(`${head}.${body}`),
  );
  return `${head}.${body}.${b64url(new Uint8Array(signature))}`;
}

const ON: AdminEnv = {
  DB,
  ACCESS_TEAM_DOMAIN: ISSUER,
  ACCESS_AUD: AUD,
  FLAG_CHAT_MESSAGES: 'enabled',
};
const OFF: AdminEnv = { ...ON, FLAG_CHAT_MESSAGES: 'off' };
const deps = () => ({ lookupKey, nowMs: () => NOW_MS });

function view(jwt: string, e: AdminEnv = ON, query = '?tab=chat'): Promise<Response> {
  return handleAdmin(
    new Request(`${ORIGIN}/${query}`, { headers: { 'Cf-Access-Jwt-Assertion': jwt } }),
    e,
    deps(),
  );
}

async function csrfFrom(jwt: string): Promise<string> {
  const match = /name="csrf" value="([a-f0-9]{64})"/.exec(await (await view(jwt)).text());
  if (match?.[1] === undefined) throw new Error('no csrf field on the page');
  return match[1];
}

function decide(
  jwt: string,
  fields: Record<string, string>,
  { origin = ORIGIN, e = ON } = {},
): Promise<Response> {
  return handleAdmin(
    new Request(`${ORIGIN}/chat/decide`, {
      method: 'POST',
      headers: {
        'Cf-Access-Jwt-Assertion': jwt,
        Origin: origin,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams(fields).toString(),
    }),
    e,
    deps(),
  );
}

const TARGET = 'synthetic-target-account-reference-0001';
let seq = 0;
const nextId = () => `${'a'.repeat(25)}${String.fromCharCode(97 + (seq++ % 20))}`;

async function openCase(status: 'locked' | 'banned' = 'locked', lockHours = 20): Promise<string> {
  const id = nextId();
  await DB.prepare(
    `INSERT INTO chat_case (id, target_ref, target_name, room_id, room_label, reports, reasons, status, opened_at, lock_until, purge_at)
     VALUES (?, ?, 'Ravi', 'room-1', 'carpool place:hyderabad #1', 3, 'abuse 2, vulgar 1', ?, ?, ?, ?)`,
  )
    .bind(
      id,
      TARGET,
      status,
      new Date(NOW_MS - 3_600_000).toISOString(),
      new Date(NOW_MS + lockHours * 3_600_000).toISOString(),
      new Date(NOW_MS + 90 * 86_400_000).toISOString(),
    )
    .run();
  return id;
}

const statusOf = async (id: string) =>
  (await DB.prepare('SELECT status, decided_by FROM chat_case WHERE id = ?').bind(id).first<{
    status: string;
    decided_by: string | null;
  }>()) ?? null;

beforeAll(async () => {
  const pair = (await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;
  privateKey = pair.privateKey;
  const jwk = (await crypto.subtle.exportKey('jwk', pair.publicKey)) as JsonWebKey;
  lookupKey = (kid) => Promise.resolve(kid === 'k1' ? jwk : null);
  for (const statement of chatMessages.split(/;\s*\n\s*\n/)) {
    const sql = statement.replaceAll(/^--.*$/gm, '').trim();
    if (sql !== '') await DB.prepare(sql).run();
  }
});

beforeEach(async () => {
  for (const table of ['chat_message', 'chat_report', 'chat_case']) {
    await DB.prepare(`DELETE FROM ${table}`).run();
  }
});

describe('admin Chat tab', () => {
  it('shows an open case with the evidence, and never an account reference', async () => {
    const id = await openCase();
    await DB.prepare(
      `INSERT INTO chat_message (id, room_id, sender_ref, sender_name, body, reply_to, created_at, purge_at)
       VALUES ('m1', 'room-1', ?, 'Ravi', 'rude words here', NULL, ?, ?), ('m2', 'room-1', 'someone-else', 'Asha', 'please stop', NULL, ?, ?)`,
    )
      .bind(
        TARGET,
        new Date(NOW_MS - 7_000_000).toISOString(),
        new Date(NOW_MS + 86_400_000).toISOString(),
        new Date(NOW_MS - 6_900_000).toISOString(),
        new Date(NOW_MS + 86_400_000).toISOString(),
      )
      .run();
    const html = await (await view(await token())).text();
    expect(html).toContain('Ravi');
    expect(html).toContain('carpool place:hyderabad #1');
    expect(html).toContain('abuse 2, vulgar 1');
    expect(html).toContain('rude words here');
    expect(html).toContain('please stop');
    expect(html).toContain('Continue ban');
    expect(html).toContain('Revoke');
    expect(html).not.toContain(TARGET);
    expect(html).not.toContain('someone-else');
    expect(id).toHaveLength(26);
  });

  it('says a lock has ended and waits for the decision', async () => {
    await openCase('locked', -2);
    const html = await (await view(await token())).text();
    expect(html).toContain('Lock ended: waiting for your decision');
    expect(html).toContain('1</strong> Open cases, 1 waiting');
  });

  it('continues a ban from a lock, once, and records who decided', async () => {
    const id = await openCase();
    const jwt = await token('staff-7');
    const csrf = await csrfFrom(jwt);
    const res = await decide(jwt, { csrf, id, do: 'continue' });
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toContain('notice=continued');
    expect(await statusOf(id)).toEqual({ status: 'banned', decided_by: 'staff-7' });
    const again = await decide(jwt, { csrf, id, do: 'continue' });
    expect(again.headers.get('Location')).toContain('notice=invalid');
  });

  it('revokes a lock or a ban, and the person can chat again', async () => {
    const locked = await openCase();
    const banned = await openCase('banned');
    const jwt = await token();
    const csrf = await csrfFrom(jwt);
    for (const id of [locked, banned]) {
      const res = await decide(jwt, { csrf, id, do: 'revoke' });
      expect(res.headers.get('Location')).toContain('notice=revoked');
      expect((await statusOf(id))?.status).toBe('revoked');
    }
    const revokedAgain = await decide(jwt, { csrf, id: locked, do: 'revoke' });
    expect(revokedAgain.headers.get('Location')).toContain('notice=invalid');
  });

  it('refuses a wrong token, another origin, bad ids and choices, and a switched-off flag', async () => {
    const id = await openCase();
    const jwt = await token();
    const csrf = await csrfFrom(jwt);
    expect((await decide(jwt, { csrf: 'f'.repeat(64), id, do: 'revoke' })).status).toBe(403);
    expect(
      (await decide(jwt, { csrf, id, do: 'revoke' }, { origin: 'https://evil.example' })).status,
    ).toBe(403);
    expect(
      (await decide(jwt, { csrf, id: 'nope', do: 'revoke' })).headers.get('Location'),
    ).toContain('invalid');
    expect((await decide(jwt, { csrf, id, do: 'ban-forever' })).headers.get('Location')).toContain(
      'invalid',
    );
    expect((await decide(jwt, { csrf, id, do: 'revoke' }, { e: OFF })).status).toBe(404);
    expect((await statusOf(id))?.status).toBe('locked');
  });

  it('only reads, without buttons, when chat is switched off here', async () => {
    await openCase();
    const html = await (await view(await token(), OFF)).text();
    expect(html).toContain('switched off in this environment');
    expect(html).not.toContain('action="/chat/decide"');
  });

  it('needs a staff sign-in', async () => {
    const res = await handleAdmin(new Request(`${ORIGIN}/?tab=chat`), ON, deps());
    expect([401, 403]).toContain(res.status);
  });
});
