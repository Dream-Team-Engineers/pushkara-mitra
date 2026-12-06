import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import freebiesMigration from '../../migrations/0012_google_freebies.sql?raw';
import { handleAdmin, type AdminEnv } from '../../src/admin/index';
import type { KeyLookup } from '../../src/security/accessJwt';

/** Content routes on the Access-protected admin Worker. Synthetic keys, subjects and rows only. */
const DB = (env as unknown as { DB: D1Database }).DB;
const ISSUER = 'https://synthetic-team.cloudflareaccess.com';
const AUD = 'synthetic-admin-aud';
const NOW_MS = Date.parse('2026-12-05T06:30:00Z');
const NOW = Math.floor(NOW_MS / 1000);

function b64url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const encodeJson = (value: unknown) => b64url(new TextEncoder().encode(JSON.stringify(value)));

let privateKey: CryptoKey;
let lookupKey: KeyLookup;

async function token(): Promise<string> {
  const head = encodeJson({ alg: 'RS256', typ: 'JWT', kid: 'k1' });
  const body = encodeJson({
    iss: ISSUER,
    aud: [AUD],
    sub: 'synthetic-admin-subject',
    iat: NOW,
    exp: NOW + 600,
  });
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    privateKey,
    new TextEncoder().encode(`${head}.${body}`),
  );
  return `${head}.${body}.${b64url(new Uint8Array(signature))}`;
}

const ENV: AdminEnv = { DB, ACCESS_TEAM_DOMAIN: ISSUER, ACCESS_AUD: AUD };

async function call(path: string, jwt: string | null, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (jwt !== null) headers.set('Cf-Access-Jwt-Assertion', jwt);
  return handleAdmin(new Request(`https://admin.example.test${path}`, { ...init, headers }), ENV, {
    lookupKey,
    nowMs: () => NOW_MS,
  });
}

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
  for (const statement of freebiesMigration.split(/;\s*\n\s*\n/)) {
    const sql = statement.replaceAll(/^--.*$/gm, '').trim();
    if (sql === '') continue;
    try {
      await DB.prepare(sql).run();
    } catch (error) {
      if (!String(error).includes('already exists')) throw error;
    }
  }
});

describe('content health on the admin Worker', () => {
  it('refuses the health view without a valid Access token', async () => {
    expect((await call('/api/health', null)).status).toBe(403);
    expect((await call('/api/health', 'not.a.token')).status).toBe(403);
  });

  it('answers the health view for staff with the dashboard security headers', async () => {
    const response = await call('/api/health', await token());
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toContain('application/json');
    expect(response.headers.get('Content-Security-Policy')).toContain("default-src 'none'");
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
    const json = await response.json<{ translationQuota: { limit: number } }>();
    expect(json.translationQuota.limit).toBe(400_000);
  });

  it('mounts no content write route: notices, translation and sheet sync are not reachable here', async () => {
    const jwt = await token();
    for (const path of ['/admin/notice', '/admin/translate', '/admin/sync-sheets']) {
      const response = await call(path, jwt, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      expect(response.status).toBe(405);
    }
    const rows = await DB.prepare('SELECT COUNT(*) AS n FROM cms_notice').first<{ n: number }>();
    expect(rows?.n).toBe(0);
  });
});
