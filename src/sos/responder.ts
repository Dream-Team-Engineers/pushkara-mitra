import type { SosCategory } from '../db/repository';

/**
 * SOS delivery to a responder (ADR 0015, gap review 11 Dec 2026). Who receives SOS alerts is the
 * Lead's decision, so nothing here names anyone: the receiver is one https webhook address set per
 * environment as a Worker secret. Without it the SOS route refuses reports (fail closed), because a
 * report that alerts nobody is worse than a clear "call 112".
 *
 * What is sent: a reference, the category the pilgrim tapped, when it was sent, and whether this is
 * a reminder. Never a location, IP address, device, name, phone number or free text (Hard Rule 1,
 * ADR 0004; OQ-035 decides whether a location may ever travel with an SOS).
 *
 * Two formats, chosen with SOS_RESPONDER_FORMAT:
 * - `json` (default): a versioned JSON body signed with HMAC-SHA256 over `timestamp.body` using
 *   SOS_RESPONDER_SECRET, in the headers X-Pushkara-Timestamp and X-Pushkara-Signature. For a
 *   staff tool or SMS gateway that checks the signature.
 * - `text`: `{"text": "..."}`, the shape that chat incoming-webhooks accept. The address itself is
 *   the secret there, so the secret is optional.
 */
export type SosResponderFormat = 'json' | 'text';

export interface SosResponderEnv {
  readonly SOS_RESPONDER_URL?: string;
  readonly SOS_RESPONDER_SECRET?: string;
  readonly SOS_RESPONDER_FORMAT?: string;
}

export interface SosResponderConfig {
  readonly url: string;
  readonly format: SosResponderFormat;
  readonly secret: string | null;
}

export interface SosAlert {
  readonly reference: string;
  readonly category: SosCategory;
  /** ISO 8601 UTC. */
  readonly createdAt: string;
  /** True when re-sent because nobody has acknowledged it yet. */
  readonly reminder: boolean;
}

/** Sends one alert; resolves true only when the receiver answered 2xx. Never throws. */
export type SosResponder = (alert: SosAlert) => Promise<boolean>;

export type SosFetcher = (url: string, init: RequestInit) => Promise<Response>;

const MIN_SECRET_LENGTH = 32;
const TIMEOUT_MS = 5000;

const CATEGORY_TEXT: Readonly<Record<SosCategory, string>> = {
  medical: 'Medical help',
  lost: 'Lost person',
  crowd: 'Crowd danger',
  other: 'Other help',
};

function validUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username !== '' || url.password !== '') return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** The configured receiver, or null when SOS cannot reach anyone (the route then refuses). */
export function sosResponderConfig(env: SosResponderEnv): SosResponderConfig | null {
  const url = validUrl((env.SOS_RESPONDER_URL ?? '').trim());
  if (url === null) return null;
  const rawFormat = (env.SOS_RESPONDER_FORMAT ?? '').trim();
  if (rawFormat !== '' && rawFormat !== 'json' && rawFormat !== 'text') return null;
  const format: SosResponderFormat = rawFormat === 'text' ? 'text' : 'json';
  const secret = (env.SOS_RESPONDER_SECRET ?? '').trim();
  if (secret !== '' && secret.length < MIN_SECRET_LENGTH) return null;
  if (format === 'json' && secret === '') return null;
  return { url, format, secret: secret === '' ? null : secret };
}

/** India time, e.g. "17:30 IST, 11 Dec". */
function istLabel(isoTime: string): string {
  const ist = new Date(Date.parse(isoTime) + 5.5 * 3_600_000);
  const month = ist.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' });
  return `${ist.toISOString().slice(11, 16)} IST, ${String(ist.getUTCDate())} ${month}`;
}

/** The plain message for chat receivers. Says what is known and, as plainly, what is not. */
export function sosText(alert: SosAlert): string {
  const lead = alert.reminder ? 'Reminder, not yet acknowledged' : 'New SOS';
  return [
    `${lead}: ${CATEGORY_TEXT[alert.category]} requested in Pushkara Mitra.`,
    `Sent ${istLabel(alert.createdAt)}. Reference ${alert.reference}.`,
    'No location or contact details come with this alert.',
    'Acknowledge it on the staff dashboard, SOS tab.',
  ].join('\n');
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function sosResponder(
  config: SosResponderConfig,
  fetcher: SosFetcher = (input, init) => fetch(input, init),
  nowSeconds: () => number = () => Math.floor(Date.now() / 1000),
): SosResponder {
  return async (alert) => {
    try {
      const body =
        config.format === 'text'
          ? JSON.stringify({ text: sosText(alert) })
          : JSON.stringify({
              kind: 'sos',
              version: 1,
              reference: alert.reference,
              category: alert.category,
              createdAt: alert.createdAt,
              reminder: alert.reminder,
            });
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (config.secret !== null) {
        const timestamp = String(nowSeconds());
        headers['X-Pushkara-Timestamp'] = timestamp;
        headers['X-Pushkara-Signature'] =
          `sha256=${await hmacHex(config.secret, `${timestamp}.${body}`)}`;
      }
      const response = await fetcher(config.url, {
        method: 'POST',
        headers,
        body,
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      return response.status >= 200 && response.status < 300;
    } catch {
      return false;
    }
  };
}
