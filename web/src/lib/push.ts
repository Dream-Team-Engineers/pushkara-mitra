/**
 * Standard Web Push subscription client for Pilgrim Safety & Travel Alerts.
 * Browser only contacts the push service selected by the browser itself (unavoidable);
 * no GPS, no precise location, and no personal names are ever sent.
 */

export type AlertLang = 'te' | 'en' | 'hi';

export interface AlertPushConfig {
  readonly enabled: boolean;
  readonly vapidPublicKey: string;
}

export type AlertSubscribeOutcome = 'ok' | 'unsupported' | 'denied' | 'unavailable' | 'failed';

const TIMEOUT_MS = 8000;

export function alertPushSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    typeof PushManager !== 'undefined' &&
    typeof Notification !== 'undefined'
  );
}

function base64UrlToUint8Array(base64url: string): Uint8Array<ArrayBuffer> {
  const padded = base64url
    .replaceAll('-', '+')
    .replaceAll('_', '/')
    .padEnd(Math.ceil(base64url.length / 4) * 4, '=');
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function arrayBufferToBase64Url(buf: ArrayBuffer | null): string {
  if (buf === null) return '';
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

export async function fetchAlertPushConfig(
  request: typeof fetch = (input, init) => fetch(input, init),
): Promise<AlertPushConfig | null> {
  try {
    const res = await request('/api/push/config', {
      method: 'GET',
      credentials: 'omit',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const data: unknown = await res.json();
    if (
      typeof data !== 'object' ||
      data === null ||
      (data as { enabled?: unknown }).enabled !== true ||
      typeof (data as { vapidPublicKey?: unknown }).vapidPublicKey !== 'string'
    ) {
      return null;
    }
    return {
      enabled: true,
      vapidPublicKey: (data as { vapidPublicKey: string }).vapidPublicKey,
    };
  } catch {
    return null;
  }
}

export async function getExistingAlertSubscription(): Promise<PushSubscription | null> {
  if (!alertPushSupported()) return null;
  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.getSubscription();
}

/**
 * Subscribes after an explicit user action ("Enable alerts") and POSTs
 * `{ endpoint, keys: { p256dh, auth }, lang, topics }` to `/api/push/subscribe`.
 */
export async function enableAlertPush(
  options: {
    readonly vapidPublicKey: string;
    readonly lang: AlertLang;
    readonly topics: readonly string[];
  },
  request: typeof fetch = (input, init) => fetch(input, init),
): Promise<AlertSubscribeOutcome> {
  if (!alertPushSupported()) return 'unsupported';
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return 'denied';

  const registration = await navigator.serviceWorker.ready;
  const existing = await registration.pushManager.getSubscription();
  const subscription =
    existing ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: base64UrlToUint8Array(options.vapidPublicKey),
    }));

  const json = subscription.toJSON();
  const p256dh = json.keys?.['p256dh'] ?? arrayBufferToBase64Url(subscription.getKey('p256dh'));
  const auth = json.keys?.['auth'] ?? arrayBufferToBase64Url(subscription.getKey('auth'));
  if (p256dh === '' || auth === '') return 'failed';

  const res = await request('/api/push/subscribe', {
    method: 'POST',
    credentials: 'omit',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      endpoint: subscription.endpoint,
      keys: { p256dh, auth },
      lang: options.lang,
      topics: options.topics,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 201 || res.status === 200) return 'ok';
  if (res.status === 404 || res.status === 503) return 'unavailable';
  return 'failed';
}

export async function disableAlertPush(
  request: typeof fetch = (input, init) => fetch(input, init),
): Promise<boolean> {
  if (!alertPushSupported()) return false;
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (subscription === null) return true;
  try {
    await request('/api/push/unsubscribe', {
      method: 'POST',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    // Still unsubscribe locally even if offline.
  }
  await subscription.unsubscribe();
  return true;
}
