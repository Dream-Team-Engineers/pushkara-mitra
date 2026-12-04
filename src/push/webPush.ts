/**
 * Standard Web Push with VAPID (ES256) and RFC 8291 (`aes128gcm`) payload encryption using WebCrypto.
 * Zero external dependencies; runs natively in Cloudflare Workers.
 * Never logs or exposes subscriber endpoints, p256dh/auth keys, or VAPID_PRIVATE.
 */

const B64URL = /^[A-Za-z0-9_-]+$/;
const SUBJECT = /^(mailto:[^\s@]+@[^\s@]+|https:\/\/[^\s/]+[^\s]*)$/;
const TIMEOUT_MS = 6000;
const RECORD_SIZE = 4096;
export const MAX_PAYLOAD_BYTES = 3072;
export const PUSH_TTL_SECONDS = 6 * 60 * 60;

export interface WebPushEnv {
  readonly FLAG_PUBLIC_PUSH?: string | undefined;
  /** Worker secret: VAPID P-256 private scalar (32 bytes base64url). */
  readonly VAPID_PRIVATE?: string | undefined;
  /** Public VAPID key (65 bytes uncompressed P-256 point base64url). */
  readonly VAPID_PUBLIC?: string | undefined;
  /** Fallback alias if shared with existing VAPID_PUBLIC_KEY var. */
  readonly VAPID_PUBLIC_KEY?: string | undefined;
  /** Contact URI, e.g. mailto:ops@pushkaramitra.app */
  readonly VAPID_SUBJECT?: string | undefined;
}

export interface VapidConfig {
  readonly privateKey: string;
  readonly publicKey: string;
  readonly subject: string;
}

export interface PushSubscriptionRecord {
  readonly endpoint: string;
  readonly p256dh: string;
  readonly auth: string;
}

export interface AlertPushPayload {
  readonly title: string;
  readonly body: string;
  readonly url: string;
  readonly severity: 'info' | 'advisory' | 'severe' | 'extreme';
}

export type PushSendOutcome = 'ok' | 'gone' | 'failed';

export function fromB64url(text: string): Uint8Array<ArrayBuffer> {
  const padded = text
    .replaceAll('-', '+')
    .replaceAll('_', '/')
    .padEnd(Math.ceil(text.length / 4) * 4, '=');
  const binary = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export function toB64url(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

export function getVapidPublic(env: WebPushEnv): string | undefined {
  const raw = env.VAPID_PUBLIC ?? env.VAPID_PUBLIC_KEY;
  return typeof raw === 'string' && B64URL.test(raw) ? raw : undefined;
}

export function getVapidConfig(env: WebPushEnv): VapidConfig | null {
  const pub = getVapidPublic(env);
  const priv = env.VAPID_PRIVATE;
  const sub = env.VAPID_SUBJECT;
  if (
    env.FLAG_PUBLIC_PUSH !== 'enabled' ||
    pub === undefined ||
    priv === undefined ||
    sub === undefined ||
    !B64URL.test(priv) ||
    !SUBJECT.test(sub)
  ) {
    return null;
  }
  return { privateKey: priv, publicKey: pub, subject: sub };
}

async function importVapidSigningKey(config: VapidConfig): Promise<CryptoKey> {
  const point = fromB64url(config.publicKey);
  const priv = fromB64url(config.privateKey);
  if (point.length !== 65 || point[0] !== 4 || priv.length !== 32) {
    throw new Error('Invalid VAPID key shape');
  }
  return crypto.subtle.importKey(
    'jwk',
    {
      kty: 'EC',
      crv: 'P-256',
      d: config.privateKey,
      x: toB64url(point.slice(1, 33)),
      y: toB64url(point.slice(33, 65)),
    },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
}

export async function signVapidAuthorization(
  endpoint: string,
  config: VapidConfig,
  nowSeconds: number,
  signingKey?: CryptoKey,
): Promise<string> {
  const header = toB64url(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const claims = toB64url(
    JSON.stringify({
      aud: new URL(endpoint).origin,
      exp: nowSeconds + 12 * 60 * 60,
      sub: config.subject,
    }),
  );
  const signed = `${header}.${claims}`;
  const sig = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    signingKey ?? (await importVapidSigningKey(config)),
    new TextEncoder().encode(signed),
  );
  return `vapid t=${signed}.${toB64url(new Uint8Array(sig))}, k=${config.publicKey}`;
}

function concatBytes(...chunks: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

async function hmacSha256(
  keyBytes: Uint8Array<ArrayBuffer>,
  data: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, data);
  return new Uint8Array(sig);
}

async function hkdfExtract(
  salt: Uint8Array<ArrayBuffer>,
  ikm: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const effectiveSalt =
    salt.length === 0 ? new Uint8Array(new ArrayBuffer(32)) : salt;
  return hmacSha256(effectiveSalt, ikm);
}

async function hkdfExpand(
  prk: Uint8Array<ArrayBuffer>,
  info: Uint8Array,
  length: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const input = concatBytes(info, new Uint8Array([1]));
  const okm = await hmacSha256(prk, input);
  return okm.slice(0, length);
}

/**
 * Encrypts a push payload according to RFC 8291 (`aes128gcm` content-encoding).
 * Enforces `MAX_PAYLOAD_BYTES` (3072 bytes) before encryption.
 */
export async function encryptWebPushPayload(
  payload: AlertPushPayload | string,
  subscription: Pick<PushSubscriptionRecord, 'p256dh' | 'auth'>,
  saltOverride?: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const text = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const plaintext = new TextEncoder().encode(text);
  if (plaintext.length > MAX_PAYLOAD_BYTES) {
    throw new Error(`Push payload exceeds ${String(MAX_PAYLOAD_BYTES)} bytes`);
  }

  const uaPublic = fromB64url(subscription.p256dh);
  const authSecret = fromB64url(subscription.auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4) {
    throw new Error('Invalid subscriber p256dh key');
  }
  if (authSecret.length !== 16) {
    throw new Error('Invalid subscriber auth secret');
  }

  const asKeyPair = (await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  )) as CryptoKeyPair;
  const asPublic = new Uint8Array(
    (await crypto.subtle.exportKey('raw', asKeyPair.publicKey)) as ArrayBuffer,
  );
  const uaPublicKey = await crypto.subtle.importKey(
    'raw',
    uaPublic,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );

  const ecdhParams: SubtleCryptoDeriveKeyAlgorithm & { public: CryptoKey } = {
    name: 'ECDH',
    public: uaPublicKey,
  };
  const sharedBits = await crypto.subtle.deriveBits(ecdhParams, asKeyPair.privateKey, 256);
  const sharedSecret = new Uint8Array(sharedBits);

  const salt = saltOverride ?? crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
  if (salt.length !== 16) throw new Error('Salt must be 16 bytes');

  const prkKey = await hkdfExtract(authSecret, sharedSecret);
  const keyInfo = concatBytes(
    new TextEncoder().encode('WebPush: info\0'),
    uaPublic,
    asPublic,
  );
  const ikm = await hkdfExpand(prkKey, keyInfo, 32);
  const prk = await hkdfExtract(salt, ikm);
  const cek = await hkdfExpand(prk, new TextEncoder().encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdfExpand(prk, new TextEncoder().encode('Content-Encoding: nonce\0'), 12);

  const aesKey = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
  const paddedPlaintext = concatBytes(plaintext, new Uint8Array([2]));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aesKey, paddedPlaintext),
  );

  const header = new Uint8Array(new ArrayBuffer(21));
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, RECORD_SIZE, false);
  header[20] = asPublic.length;

  return concatBytes(header, asPublic, ciphertext);
}

/** Sends one encrypted Web Push notification. Never throws and never reveals the endpoint. */
export async function sendEncryptedPush(
  subscription: PushSubscriptionRecord,
  payload: AlertPushPayload,
  config: VapidConfig,
  nowSeconds: number,
  signingKey?: CryptoKey,
  fetcher: typeof fetch = fetch,
): Promise<PushSendOutcome> {
  try {
    const body = await encryptWebPushPayload(payload, subscription);
    const authorization = await signVapidAuthorization(
      subscription.endpoint,
      config,
      nowSeconds,
      signingKey,
    );
    const response = await fetcher(subscription.endpoint, {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        Authorization: authorization,
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(PUSH_TTL_SECONDS),
        Urgency: payload.severity === 'extreme' || payload.severity === 'severe' ? 'high' : 'normal',
      },
      body,
    });
    if (response.status >= 200 && response.status < 300) return 'ok';
    return response.status === 404 || response.status === 410 ? 'gone' : 'failed';
  } catch {
    return 'failed';
  }
}

export { importVapidSigningKey };
