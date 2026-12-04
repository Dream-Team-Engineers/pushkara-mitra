import { z } from 'zod';

/**
 * Google Service Account OAuth2 JWT (RS256) exchange using WebCrypto (`importKey('pkcs8', ...)`).
 * Runs ONLY inside the Worker. Access tokens are cached in isolate memory for ~50 minutes.
 * Never logs credentials, private keys, or access tokens.
 */
export const SHEETS_READONLY_SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';
export const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';

const DEFAULT_TOKEN_URI = 'https://oauth2.googleapis.com/token';
const TOKEN_TTL_SECONDS = 3600;
const MEMORY_CACHE_MS = 50 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;

const serviceAccountSchema = z.object({
  client_email: z.email(),
  private_key: z.string().includes('PRIVATE KEY'),
  token_uri: z.url().optional(),
});

export type ServiceAccountKey = z.infer<typeof serviceAccountSchema>;

interface CachedToken {
  readonly accessToken: string;
  readonly expiresAtMs: number;
}

const tokenCache = new Map<string, CachedToken>();

/** Exposed for unit tests only. */
export function clearTokenCache(): void {
  tokenCache.clear();
}

function toB64url(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function pemToDer(pem: string): Uint8Array<ArrayBuffer> {
  const body = pem
    .replace(/-----BEGIN [^-]+-----/g, '')
    .replace(/-----END [^-]+-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(body);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function parseServiceAccountJson(raw: string | undefined): ServiceAccountKey {
  if (raw === undefined || raw.trim() === '') {
    throw new Error('GOOGLE_SA_JSON is not configured');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('GOOGLE_SA_JSON is invalid JSON');
  }
  const result = serviceAccountSchema.safeParse(parsed);
  if (!result.success) {
    throw new Error('GOOGLE_SA_JSON does not match service account schema');
  }
  return result.data;
}

/** Builds and signs a Google OAuth2 JWT assertion (RS256) using WebCrypto PKCS#8 import. */
export async function createSignedJwt(
  sa: ServiceAccountKey,
  scope: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): Promise<string> {
  const tokenUri = sa.token_uri ?? DEFAULT_TOKEN_URI;
  const header = toB64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = toB64url(
    JSON.stringify({
      iss: sa.client_email,
      scope,
      aud: tokenUri,
      iat: nowSeconds,
      exp: nowSeconds + TOKEN_TTL_SECONDS,
    }),
  );
  const signingInput = `${header}.${claims}`;
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToDer(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(signingInput),
  );
  return `${signingInput}.${toB64url(new Uint8Array(sig))}`;
}

const tokenResponseSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().positive().optional(),
});

/** Exchanges a service account JWT for a short-lived Google OAuth2 access token (~50m cached). */
export async function getGoogleAccessToken(
  saJson: string | undefined,
  scope: string = SHEETS_READONLY_SCOPE,
  fetcher: typeof fetch = fetch,
  nowMs: number = Date.now(),
): Promise<string> {
  const sa = parseServiceAccountJson(saJson);
  const cacheKey = `${sa.client_email}|${scope}`;
  const cached = tokenCache.get(cacheKey);
  if (cached !== undefined && cached.expiresAtMs > nowMs) {
    return cached.accessToken;
  }

  const assertion = await createSignedJwt(sa, scope, Math.floor(nowMs / 1000));
  const tokenUri = sa.token_uri ?? DEFAULT_TOKEN_URI;
  const response = await fetcher(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Google OAuth token exchange failed (${String(response.status)})`);
  }
  const parsed = tokenResponseSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new Error('Google OAuth token response malformed');
  }
  const ttlMs =
    parsed.data.expires_in !== undefined
      ? Math.min(MEMORY_CACHE_MS, Math.max(60_000, (parsed.data.expires_in - 60) * 1000))
      : MEMORY_CACHE_MS;
  tokenCache.set(cacheKey, {
    accessToken: parsed.data.access_token,
    expiresAtMs: nowMs + ttlMs,
  });
  return parsed.data.access_token;
}
