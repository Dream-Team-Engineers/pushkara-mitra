import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import core from '../../migrations/0002_backend_core.sql?raw';
import groupName from '../../migrations/0004_group_name.sql?raw';
import groupBlock from '../../migrations/0005_group_block.sql?raw';
import groupRequest from '../../migrations/0016_group_request.sql?raw';
import partners from '../../migrations/0007_partners.sql?raw';
import pushMigration from '../../migrations/0010_partner_push.sql?raw';
import businessMigration from '../../migrations/0014_business_partners.sql?raw';
import { sha256Hex } from '../../src/db/ids';
import { d1Repository } from '../../src/db/repository';
import { handleV1, type V1Deps } from '../../src/routes/v1';
import type { Jwk } from '../../src/security/googleIdToken';
import { unlimited } from '../../src/security/rateLimit';
import {
  createNonce,
  createSessionToken,
  NONCE_COOKIE,
  pseudonymFor,
  SESSION_COOKIE,
} from '../../src/security/session';

/** Business partners (migration 0014): registration, listings, public list. Synthetic people only. */
const SECRET = 'test-secret-value-that-is-long-enough-0123456789';
const CLIENT_ID = 'client-123.apps.googleusercontent.com';
const NOW = 1_800_000_000;
const ORIGIN = 'https://example.test';
const DB = (env as unknown as { DB: D1Database }).DB;
const repo = d1Repository(DB);

function b64url(input: string | Uint8Array): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

let privateKey: CryptoKey;
let jwk: Jwk;

beforeAll(async () => {
  for (const migration of [
    core,
    groupName,
    groupBlock,
    groupRequest,
    partners,
    pushMigration,
    businessMigration,
  ]) {
    for (const statement of migration.split(/;\s*\n\s*\n/)) {
      const sql = statement.trim();
      if (sql !== '') await DB.prepare(sql).run();
    }
  }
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
  const exported = (await crypto.subtle.exportKey('jwk', pair.publicKey)) as JsonWebKey;
  privateKey = pair.privateKey;
  jwk = { kid: 'key-1', kty: 'RSA', alg: 'RS256', n: exported.n ?? '', e: exported.e ?? '' };
});

async function googleToken(sub: string, name: string, nonce: string): Promise<string> {
  const head = b64url(JSON.stringify({ alg: 'RS256', kid: 'key-1', typ: 'JWT' }));
  const body = b64url(
    JSON.stringify({
      iss: 'https://accounts.google.com',
      aud: CLIENT_ID,
      exp: NOW + 3000,
      iat: NOW - 10,
      sub,
      email: `${sub}@example.com`,
      email_verified: true,
      name,
      nonce,
    }),
  );
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    privateKey,
    new TextEncoder().encode(`${head}.${body}`),
  );
  return `${head}.${body}.${b64url(new Uint8Array(signature))}`;
}

async function signIn(sub: string, name: string): Promise<{ cookie: string; ref: string }> {
  const sid = `sid-${sub}-${crypto.randomUUID()}`;
  const ref = await pseudonymFor(sub, SECRET);
  await repo.createSession({
    idHash: await sha256Hex(sid),
    subjectRef: ref,
    createdAt: new Date(NOW * 1000).toISOString(),
    expiresAt: new Date((NOW + 2 * 86_400) * 1000).toISOString(),
  });
  return {
    cookie: `${SESSION_COOKIE}=${await createSessionToken({ sub, name }, SECRET, NOW, sid)}`,
    ref,
  };
}

const ON = { FLAG_PARTNERS: 'enabled' };
function call(
  path: string,
  init: RequestInit = {},
  { flags = ON, now = NOW }: { flags?: object; now?: number } = {},
): Promise<Response> {
  const deps: V1Deps = {
    env: flags,
    repo,
    sessionSecret: SECRET,
    googleClientId: CLIENT_ID,
    googleKeys: () => Promise.resolve([jwk]),
    limiter: unlimited,
    nowSeconds: () => now,
  };
  return handleV1(new Request(`${ORIGIN}${path}`, init), deps);
}

function post(path: string, body: unknown, cookie: string, now = NOW): Promise<Response> {
  return call(
    path,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: cookie },
      body: JSON.stringify(body),
    },
    { now },
  );
}

const get = (path: string, cookie = '', now = NOW) =>
  call(path, { headers: cookie === '' ? {} : { Cookie: cookie } }, { now });

const DAY = '2027-01-16';
const LATER = '2027-01-18';
const listing = {
  category: 'shop',
  service: 'puja_items',
  ghatId: 'kotilingala',
  fromDate: DAY,
  toDate: LATER,
};

/** Registers with a fresh nonce and a Google token for the same account. */
async function register(
  person: { cookie: string },
  sub: string,
  extra: Record<string, unknown> = {},
  tokenSub = sub,
): Promise<Response> {
  const nonceCookie = await createNonce(SECRET, NOW);
  const token = await googleToken(tokenSub, 'Ravi Kumar', nonceCookie.split('.')[0] ?? '');
  return post(
    '/api/v1/partners/business/apply',
    { credential: token, ...listing, locale: 'en', consent: true, adult: true, ...extra },
    `${person.cookie}; ${NONCE_COOKIE}=${nonceCookie}`,
  );
}

async function approve(ref: string): Promise<void> {
  await DB.prepare("UPDATE business_profile SET status = 'approved' WHERE subject_ref = ?")
    .bind(ref)
    .run();
}

let n = 0;
const uniq = () => `b${String(++n)}-${crypto.randomUUID().slice(0, 8)}`;

describe('business partners', () => {
  it('registers, lists the person own status, and is independent of volunteer status', async () => {
    const sub = uniq();
    const person = await signIn(sub, 'Ravi Kumar');
    expect((await register(person, sub)).status).toBe(201);
    const mine = await (
      await get('/api/v1/partners/business', person.cookie)
    ).json<{
      status: string;
      listings: { id: string; ghatId: string }[];
    }>();
    expect(mine.status).toBe('pending');
    expect(mine.listings).toHaveLength(1);
    // Not a volunteer: the volunteer record is untouched.
    expect(await (await get('/api/v1/partners/me', person.cookie)).json()).toEqual({
      status: 'none',
    });
    expect((await register(person, sub)).status).toBe(409);
  });

  it('shows a listing publicly only once staff approve, with no contact detail', async () => {
    const sub = uniq();
    const person = await signIn(sub, 'Ravi Kumar');
    await register(person, sub, { ghatId: 'only-here-ghat' });
    const url = '/api/v1/partners/business/list?ghat=only-here-ghat';
    const before = await (await get(url)).json<{ listings: unknown[] }>();
    expect(before.listings).toHaveLength(0);
    await approve(person.ref);
    const text = await (await get(url)).text();
    const after = JSON.parse(text) as { listings: { name: string; category: string }[] };
    expect(after.listings).toHaveLength(1);
    expect(after.listings[0]?.name).toBe('Ravi Kumar');
    expect(text).not.toContain('@');
    expect(text).not.toContain(person.ref);
  });

  it('adds several listings (ghats, dates), removes one, and caps at 10', async () => {
    const sub = uniq();
    const person = await signIn(sub, 'Ravi Kumar');
    await register(person, sub);
    const add = (ghatId: string) =>
      post('/api/v1/partners/business/listings', { ...listing, ghatId }, person.cookie);
    for (let i = 0; i < 9; i += 1) expect((await add(`g${String(i)}`)).status).toBe(201);
    expect((await add('one-too-many')).status).toBe(429);
    const mine = await (
      await get('/api/v1/partners/business', person.cookie)
    ).json<{
      listings: { id: string }[];
    }>();
    expect(mine.listings).toHaveLength(10);
    const id = mine.listings[0]?.id ?? '';
    expect(
      (await post('/api/v1/partners/business/listings/remove', { id }, person.cookie)).status,
    ).toBe(204);
    expect(
      (await post('/api/v1/partners/business/listings/remove', { id }, person.cookie)).status,
    ).toBe(404);
  });

  it('refuses a stranger adding or removing, and a person with no registration', async () => {
    const sub = uniq();
    const owner = await signIn(sub, 'Ravi Kumar');
    await register(owner, sub);
    const other = await signIn(uniq(), 'Someone Else');
    expect((await post('/api/v1/partners/business/listings', listing, other.cookie)).status).toBe(
      403,
    );
    const mine = await (
      await get('/api/v1/partners/business', owner.cookie)
    ).json<{
      listings: { id: string }[];
    }>();
    expect(
      (
        await post(
          '/api/v1/partners/business/listings/remove',
          { id: mine.listings[0]?.id },
          other.cookie,
        )
      ).status,
    ).toBe(404);
  });

  it('refuses bad categories, services, ghats, dates and missing consent', async () => {
    const person = await signIn(uniq(), 'Ravi Kumar');
    const bad: Record<string, unknown>[] = [
      { category: 'bank' },
      { category: 'pandit', service: 'puja_items' },
      { ghatId: 'Bad Ghat!' },
      { fromDate: '2027-02-30' },
      { fromDate: LATER, toDate: DAY },
      { fromDate: '2027-01-16', toDate: '2029-01-01' },
      { toDate: '2020-01-01', fromDate: '2020-01-01' },
      { consent: false },
      { adult: false },
      { extra: 'x' },
    ];
    for (const extra of bad) {
      expect((await register(person, uniq(), extra)).status).toBe(400);
    }
  });

  it('refuses a token for a different account, and requires sign-in', async () => {
    const sub = uniq();
    const person = await signIn(sub, 'Ravi Kumar');
    expect((await register(person, sub, {}, uniq())).status).toBe(401);
    expect((await get('/api/v1/partners/business')).status).toBe(401);
  });

  it('erases the registration and listings with the account', async () => {
    const sub = uniq();
    const person = await signIn(sub, 'Ravi Kumar');
    await register(person, sub);
    await repo.eraseSubject(person.ref);
    expect(await repo.getBusiness(person.ref)).toBeNull();
    const row = await DB.prepare('SELECT COUNT(*) AS n FROM business_listing WHERE subject_ref = ?')
      .bind(person.ref)
      .first<{ n: number }>();
    expect(row?.n).toBe(0);
  });
});
