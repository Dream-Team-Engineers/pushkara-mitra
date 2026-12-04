import { z } from 'zod';
import { envFlags } from '../flags';
import { fromB64url, getVapidPublic, type WebPushEnv } from '../push/webPush';
import { isPushEndpoint } from '../security/pushEndpoint';

/**
 * Public Web Push subscription routes (no personal data, no GPS, no names):
 * - GET  /api/push/config       returns { enabled: true, vapidPublicKey }
 * - POST /api/push/subscribe    stores { endpoint, keys:{p256dh,auth}, lang, topics }
 * - POST /api/push/unsubscribe  deletes subscription by endpoint
 */
export const PUSH_PREFIX = '/api/push/';
const NO_STORE = { 'Cache-Control': 'no-store' } as const;
const TOPIC_SLUG = /^[a-z0-9_-]{1,24}$/;
const MAX_BODY_BYTES = 2048;

const subscribeSchema = z
  .object({
    endpoint: z.string().refine((val) => isPushEndpoint(val), 'Invalid push endpoint'),
    keys: z
      .object({
        p256dh: z.string().refine((val) => {
          try {
            const b = fromB64url(val);
            return b.length === 65 && b[0] === 4;
          } catch {
            return false;
          }
        }, 'Invalid p256dh key'),
        auth: z.string().refine((val) => {
          try {
            return fromB64url(val).length === 16;
          } catch {
            return false;
          }
        }, 'Invalid auth key'),
      })
      .strict(),
    lang: z.enum(['te', 'en', 'hi']),
    topics: z
      .array(z.string().trim().toLowerCase().regex(TOPIC_SLUG))
      .min(1)
      .max(10)
      .transform((list) => [...new Set(list)]),
  })
  .strict();

const unsubscribeSchema = z
  .object({
    endpoint: z.string().refine((val) => isPushEndpoint(val), 'Invalid push endpoint'),
  })
  .strict();

export interface PushRouteEnv extends WebPushEnv {
  readonly DB?: D1Database | undefined;
}

export async function handlePublicPush(
  request: Request,
  env: PushRouteEnv,
  nowMs: number = Date.now(),
): Promise<Response> {
  const { pathname } = new URL(request.url);
  const publicKey = getVapidPublic(env);
  if (!envFlags(env).isEnabled('public-push') || publicKey === undefined) {
    return Response.json(
      { error: { code: 'NOT_FOUND', message: 'Push alerts are not enabled.' } },
      { status: 404, headers: NO_STORE },
    );
  }

  if (pathname === '/api/push/config') {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    }
    return Response.json({ enabled: true, vapidPublicKey: publicKey }, { headers: NO_STORE });
  }

  if (pathname !== '/api/push/subscribe' && pathname !== '/api/push/unsubscribe') {
    return new Response('Not Found', { status: 404, headers: NO_STORE });
  }

  if (request.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'POST' } });
  }

  if (env.DB === undefined) {
    return Response.json(
      { error: { code: 'UNAVAILABLE', message: 'Database unavailable.' } },
      { status: 503, headers: NO_STORE },
    );
  }

  if (!(request.headers.get('Content-Type') ?? '').toLowerCase().startsWith('application/json')) {
    return Response.json(
      { error: { code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Send JSON.' } },
      { status: 415, headers: NO_STORE },
    );
  }

  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) {
    return Response.json(
      { error: { code: 'TOO_LARGE', message: 'Payload too large.' } },
      { status: 413, headers: NO_STORE },
    );
  }

  let rawBody: unknown;
  try {
    rawBody = JSON.parse(text);
  } catch {
    return Response.json(
      { error: { code: 'INVALID_REQUEST', message: 'Invalid JSON.' } },
      { status: 400, headers: NO_STORE },
    );
  }

  if (pathname === '/api/push/subscribe') {
    const parsed = subscribeSchema.safeParse(rawBody);
    if (!parsed.success) {
      return Response.json(
        { error: { code: 'INVALID_REQUEST', message: 'Invalid push subscription.' } },
        { status: 400, headers: NO_STORE },
      );
    }
    const { endpoint, keys, lang, topics } = parsed.data;
    const nowIso = new Date(nowMs).toISOString();
    await env.DB.prepare(
      `INSERT INTO push_sub (endpoint, p256dh, auth, lang, topics, created_at, last_ok_at, fail_count)
         VALUES (?, ?, ?, ?, ?, ?, NULL, 0)
         ON CONFLICT (endpoint) DO UPDATE SET
           p256dh = excluded.p256dh,
           auth = excluded.auth,
           lang = excluded.lang,
           topics = excluded.topics,
           fail_count = 0`,
    )
      .bind(endpoint, keys.p256dh, keys.auth, lang, JSON.stringify(topics), nowIso)
      .run();
    return Response.json({ subscribed: true, lang, topics }, { status: 201, headers: NO_STORE });
  }

  const parsedUnsub = unsubscribeSchema.safeParse(rawBody);
  if (!parsedUnsub.success) {
    return Response.json(
      { error: { code: 'INVALID_REQUEST', message: 'Invalid push endpoint.' } },
      { status: 400, headers: NO_STORE },
    );
  }
  await env.DB.prepare('DELETE FROM push_sub WHERE endpoint = ?')
    .bind(parsedUnsub.data.endpoint)
    .run();
  return new Response(null, { status: 204, headers: NO_STORE });
}
