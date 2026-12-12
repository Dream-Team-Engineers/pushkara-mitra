import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import core from '../../migrations/0002_backend_core.sql?raw';
import sosAudit from '../../migrations/0018_sos_audit.sql?raw';
import { handleAdmin, type AdminEnv } from '../../src/admin/index';
import { d1Repository } from '../../src/db/repository';
import type { KeyLookup } from '../../src/security/accessJwt';

/** Admin SOS tab (ADR 0015, gap review 11 Dec 2026). Synthetic keys, staff and reports only. */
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

const ON: AdminEnv = { DB, ACCESS_TEAM_DOMAIN: ISSUER, ACCESS_AUD: AUD, FLAG_SOS: 'enabled' };
const OFF: AdminEnv = { ...ON, FLAG_SOS: 'off' };
const deps = () => ({ lookupKey, nowMs: () => NOW_MS });

function view(jwt: string, e: AdminEnv = ON, query = '?tab=sos'): Promise<Response> {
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

function acknowledge(
  jwt: string,
  fields: Record<string, string>,
  { origin = ORIGIN, e = ON } = {},
): Promise<Response> {
  return handleAdmin(
    new Request(`${ORIGIN}/sos/acknowledge`, {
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

let seq = 0;
async function report(minutesAgo: number, category: 'medical' | 'lost' = 'medical') {
  return d1Repository(DB).insertSos({
    requestHash: `synthetic-hash-${String(++seq)}`,
    category,
    createdAt: new Date(NOW_MS - minutesAgo * 60_000).toISOString(),
  });
}

const statusOf = async (id: string) =>
  (
    await DB.prepare('SELECT status FROM sos_request WHERE id = ?')
      .bind(id)
      .first<{ status: string }>()
  )?.status;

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
  for (const migration of [core, sosAudit]) {
    for (const statement of migration.split(/;\s*\n\s*\n/)) {
      const sql = statement.replaceAll(/^--.*$/gm, '').trim();
      if (sql !== '') await DB.prepare(sql).run();
    }
  }
});

describe('admin SOS tab', () => {
  it('lists waiting reports longest first, with no location, and only reads while SOS is off', async () => {
    const older = await report(40, 'lost');
    const newer = await report(5);
    const jwt = await token();
    const off = await (await view(jwt, OFF)).text();
    expect(off).toContain('SOS is switched off in this environment');
    expect(off).not.toContain('action="/sos/acknowledge"');
    const on = await (await view(jwt)).text();
    expect(on.indexOf(older.id)).toBeLessThan(on.indexOf(newer.id));
    expect(on).toContain('Lost person');
    expect(on).toContain('action="/sos/acknowledge"');
    expect(on).toContain('http-equiv="refresh" content="30"');
    expect(on).not.toMatch(/latitude|longitude|<script/i);
  });

  it('acknowledges once, records who did it, and stops the reminders', async () => {
    const { id } = await report(20);
    const jwt = await token('synthetic-staff-2');
    const csrf = await csrfFrom(jwt);
    const done = await acknowledge(jwt, { csrf, id });
    expect(done.status).toBe(303);
    expect(done.headers.get('Location')).toBe('/?tab=sos&notice=acknowledged');
    expect(await statusOf(id)).toBe('acknowledged');
    const audit = await DB.prepare('SELECT admin, action FROM sos_audit WHERE sos_id = ?')
      .bind(id)
      .all<{ admin: string; action: string }>();
    expect(audit.results).toEqual([{ admin: 'synthetic-staff-2', action: 'acknowledged' }]);
    const again = await acknowledge(jwt, { csrf, id });
    expect(again.headers.get('Location')).toBe('/?tab=sos&notice=invalid');
    const waiting = await d1Repository(DB).listUnacknowledgedSos(
      new Date(NOW_MS - 7_200_000).toISOString(),
      new Date(NOW_MS).toISOString(),
      20,
    );
    expect(waiting.map((row) => row.id)).not.toContain(id);
  });

  it('refuses a write while SOS is off, from another origin, or without the page token', async () => {
    const { id } = await report(15);
    const jwt = await token();
    const csrf = await csrfFrom(jwt);
    expect((await acknowledge(jwt, { csrf, id }, { e: OFF })).status).toBe(404);
    expect((await acknowledge(jwt, { csrf, id }, { origin: 'https://evil.example' })).status).toBe(
      403,
    );
    expect((await acknowledge(jwt, { csrf: 'x'.repeat(64), id })).status).toBe(403);
    expect((await acknowledge(jwt, { csrf, id: 'not-an-id' })).headers.get('Location')).toBe(
      '/?tab=sos&notice=invalid',
    );
    expect(await statusOf(id)).toBe('received');
  });
});
