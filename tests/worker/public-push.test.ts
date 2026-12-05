import { env } from 'cloudflare:test';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import freebiesMigration from '../../migrations/0012_google_freebies.sql?raw';
import { runAlertsJob } from '../../src/jobs/alerts';
import {
  buildPayloadsByLang,
  enqueueAlertPush,
  processPushBatch,
  PUSH_BATCH_SIZE,
  type PushQueueMessage,
} from '../../src/push/queue';
import {
  encryptWebPushPayload,
  fromB64url,
  MAX_PAYLOAD_BYTES,
  toB64url,
  type VapidConfig,
} from '../../src/push/webPush';
import worker from '../../src/index';

const DB = (env as unknown as { DB: D1Database }).DB;
const NOW = 1_800_000_000_000;
const NOW_SEC = Math.floor(NOW / 1000);

let vapidConfig: VapidConfig;

beforeAll(async () => {
  for (const statement of freebiesMigration.split(/;\s*\n\s*\n/)) {
    const sql = statement.trim();
    if (sql !== '') await DB.prepare(sql).run();
  }
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const jwk = (await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey;
  const point = new Uint8Array(65);
  point[0] = 4;
  point.set(fromB64url(jwk.x ?? ''), 1);
  point.set(fromB64url(jwk.y ?? ''), 33);
  vapidConfig = {
    privateKey: jwk.d ?? '',
    publicKey: toB64url(point),
    subject: 'mailto:ops@pushkaramitra.app',
  };
});

beforeEach(async () => {
  await DB.batch([
    DB.prepare('DELETE FROM push_sub'),
    DB.prepare('DELETE FROM push_topic_rate'),
    DB.prepare('DELETE FROM alert_seen'),
    DB.prepare('DELETE FROM fetch_log'),
  ]);
});

function concatBytes(...chunks: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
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
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, data));
}

async function decryptAes128Gcm(
  encrypted: Uint8Array<ArrayBuffer>,
  uaPrivateKey: CryptoKey,
  uaPublicRaw: Uint8Array<ArrayBuffer>,
  authSecret: Uint8Array<ArrayBuffer>,
): Promise<string> {
  const salt = encrypted.slice(0, 16);
  const idLen = encrypted[20] ?? 0;
  const asPublicRaw = encrypted.slice(21, 21 + idLen);
  const ciphertext = encrypted.slice(21 + idLen);

  const asPubKey = await crypto.subtle.importKey(
    'raw',
    asPublicRaw,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );
  const ecdhParams: SubtleCryptoDeriveKeyAlgorithm & { public: CryptoKey } = {
    name: 'ECDH',
    public: asPubKey,
  };
  const shared = new Uint8Array(await crypto.subtle.deriveBits(ecdhParams, uaPrivateKey, 256));
  const prkKey = await hmacSha256(authSecret, shared);
  const keyInfo = concatBytes(
    new TextEncoder().encode('WebPush: info\0'),
    uaPublicRaw,
    asPublicRaw,
  );
  const ikm = (await hmacSha256(prkKey, concatBytes(keyInfo, new Uint8Array([1])))).slice(0, 32);
  const prk = await hmacSha256(salt, ikm);
  const cek = (
    await hmacSha256(
      prk,
      concatBytes(new TextEncoder().encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])),
    )
  ).slice(0, 16);
  const nonce = (
    await hmacSha256(
      prk,
      concatBytes(new TextEncoder().encode('Content-Encoding: nonce\0'), new Uint8Array([1])),
    )
  ).slice(0, 12);

  const aesKey = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['decrypt']);
  const padded = new Uint8Array(
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, aesKey, ciphertext),
  );
  // Strip trailing 0x02 delimiter (RFC 8188 last record).
  expect(padded[padded.length - 1]).toBe(2);
  return new TextDecoder().decode(padded.slice(0, padded.length - 1));
}

async function makeSubscriber(
  index: number,
  lang: 'te' | 'en' | 'hi' = 'te',
  topics = ['all', 'rjy'],
) {
  const kp = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const pubRaw = new Uint8Array(
    (await crypto.subtle.exportKey('raw', kp.publicKey)) as ArrayBuffer,
  );
  const auth = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
  return {
    endpoint: `https://fcm.googleapis.com/fcm/send/sub-${String(index)}`,
    p256dh: toB64url(pubRaw),
    auth: toB64url(auth),
    lang,
    topics,
    kp,
    pubRaw,
    authRaw: auth,
  };
}

describe('RFC 8291 Web Push payload encryption & subscription API', () => {
  it('encrypts payloads with aes128gcm and decrypts back to the exact JSON', async () => {
    const sub = await makeSubscriber(1, 'te');
    const payload = {
      title: 'భద్రతా హెచ్చరిక',
      body: 'రాజమహేంద్రవరంలో భారీ వర్షం',
      url: '/#/alerts',
      severity: 'severe' as const,
    };
    const encrypted = await encryptWebPushPayload(payload, { p256dh: sub.p256dh, auth: sub.auth });
    const decrypted = await decryptAes128Gcm(encrypted, sub.kp.privateKey, sub.pubRaw, sub.authRaw);
    expect(JSON.parse(decrypted)).toEqual(payload);

    // Enforces ~3 KB payload ceiling.
    await expect(
      encryptWebPushPayload('x'.repeat(MAX_PAYLOAD_BYTES + 1), {
        p256dh: sub.p256dh,
        auth: sub.auth,
      }),
    ).rejects.toThrow();
  });

  it('validates /api/push/subscribe and rejects GPS/coordinate/unknown fields', async () => {
    const sub = await makeSubscriber(2, 'hi', ['all', 'kovvur']);
    const envWithPush = {
      DB,
      FLAG_PUBLIC_PUSH: 'enabled',
      VAPID_PUBLIC: vapidConfig.publicKey,
    };

    const cfg = await worker.fetch(
      new Request('https://example.test/api/push/config'),
      envWithPush,
    );
    expect(cfg.status).toBe(200);
    expect(await cfg.json()).toEqual({ enabled: true, vapidPublicKey: vapidConfig.publicKey });

    // Reject lat/lon or extra fields.
    const bad = await worker.fetch(
      new Request('https://example.test/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
          lang: 'hi',
          topics: ['kovvur'],
          lat: 17.0,
        }),
      }),
      envWithPush,
    );
    expect(bad.status).toBe(400);

    const good = await worker.fetch(
      new Request('https://example.test/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
          lang: 'hi',
          topics: ['all', 'kovvur'],
        }),
      }),
      envWithPush,
    );
    expect(good.status).toBe(201);
  });
});

describe('Queue batching, 410 cleanup, fail_count, and topic rate limiting', () => {
  it('enqueues in batches of 25 and respects 10-minute topic rate limit unless Extreme', async () => {
    const subs = await Promise.all(
      Array.from({ length: 60 }, (_, i) =>
        makeSubscriber(i + 10, i % 2 === 0 ? 'te' : 'en', ['rjy']),
      ),
    );
    await DB.batch(
      subs.map((s) =>
        DB.prepare(
          `INSERT INTO push_sub (endpoint, p256dh, auth, lang, topics, created_at)
           VALUES (?, ?, ?, ?, ?, '2027-06-25T00:00:00.000Z')`,
        ).bind(s.endpoint, s.p256dh, s.auth, s.lang, JSON.stringify(s.topics)),
      ),
    );

    const queuedMessages: PushQueueMessage[] = [];
    const fakeQueue = {
      send: (msg: PushQueueMessage) => {
        queuedMessages.push(msg);
        return Promise.resolve();
      },
    } as unknown as Queue<PushQueueMessage>;

    const pushEnv = {
      FLAG_PUBLIC_PUSH: 'enabled',
      VAPID_PUBLIC: vapidConfig.publicKey,
      VAPID_PRIVATE: vapidConfig.privateKey,
      VAPID_SUBJECT: vapidConfig.subject,
    };

    const first = await enqueueAlertPush(
      DB,
      fakeQueue,
      pushEnv,
      {
        topics: ['rjy'],
        severity: 'severe',
        url: '/#/alerts',
        localized: {
          en: { title: 'Heavy rain', body: 'Stay inside' },
          te: { title: 'భారీ వర్షం', body: 'సురక్షితంగా ఉండండి' },
          hi: { title: 'भारी बारिश', body: 'सुरक्षित रहें' },
        },
      },
      fetch,
      NOW,
    );
    expect(first.targetedSubscriptions).toBe(60);
    expect(first.enqueuedBatches).toBe(3);
    expect(queuedMessages.map((m) => m.targets.length)).toEqual([
      PUSH_BATCH_SIZE,
      PUSH_BATCH_SIZE,
      10,
    ]);

    // Second severe alert for the same topic within 10 min is rate-limited.
    const throttled = await enqueueAlertPush(
      DB,
      fakeQueue,
      pushEnv,
      {
        topics: ['rjy'],
        severity: 'severe',
        url: '/#/alerts',
        localized: {
          en: { title: 'Followup', body: 'Body' },
          te: { title: 'Followup', body: 'Body' },
          hi: { title: 'Followup', body: 'Body' },
        },
      },
      fetch,
      NOW + 3 * 60_000,
    );
    expect(throttled.enqueuedBatches).toBe(0);
    expect(throttled.skippedTopics).toEqual(['rjy']);

    // Extreme severity bypasses the 10-minute topic rate limit.
    const extreme = await enqueueAlertPush(
      DB,
      fakeQueue,
      pushEnv,
      {
        topics: ['rjy'],
        severity: 'extreme',
        url: '/#/alerts',
        localized: {
          en: { title: 'Flash flood', body: 'Move to high ground' },
          te: { title: 'వరద హెచ్చరిక', body: 'సురక్షిత ప్రాంతానికి వెళ్ళండి' },
          hi: { title: 'बाढ़ चेतावनी', body: 'ऊंचे स्थान पर जाएं' },
        },
      },
      fetch,
      NOW + 3 * 60_000,
    );
    expect(extreme.enqueuedBatches).toBe(3);
  });

  it('deletes 404/410 subscriptions, increments fail_count on 500, and records last_ok_at on 201', async () => {
    const okSub = await makeSubscriber(100, 'en');
    const goneSub = await makeSubscriber(101, 'te');
    const errSub = await makeSubscriber(102, 'hi');
    await DB.batch(
      [okSub, goneSub, errSub].map((s) =>
        DB.prepare(
          `INSERT INTO push_sub (endpoint, p256dh, auth, lang, topics, created_at)
           VALUES (?, ?, ?, ?, '["all"]', '2027-06-25T00:00:00.000Z')`,
        ).bind(s.endpoint, s.p256dh, s.auth, s.lang),
      ),
    );

    const payloadsByLang = buildPayloadsByLang(
      {
        en: { title: 'Alert EN', body: 'Body EN' },
        te: { title: 'Alert TE', body: 'Body TE' },
        hi: { title: 'Alert HI', body: 'Body HI' },
      },
      '/#/alerts',
      'severe',
    );

    const pushEnv = {
      FLAG_PUBLIC_PUSH: 'enabled',
      VAPID_PUBLIC: vapidConfig.publicKey,
      VAPID_PRIVATE: vapidConfig.privateKey,
      VAPID_SUBJECT: vapidConfig.subject,
    };

    const fetcher: typeof fetch = (url) => {
      const target = typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
      if (target === goneSub.endpoint) return Promise.resolve(new Response(null, { status: 410 }));
      if (target === errSub.endpoint) return Promise.resolve(new Response(null, { status: 500 }));
      return Promise.resolve(new Response(null, { status: 201 }));
    };

    const summary = await processPushBatch(
      DB,
      pushEnv,
      {
        kind: 'alert-push-batch',
        severity: 'severe',
        url: '/#/alerts',
        payloadsByLang,
        targets: [
          { endpoint: okSub.endpoint, p256dh: okSub.p256dh, auth: okSub.auth, lang: 'en' },
          { endpoint: goneSub.endpoint, p256dh: goneSub.p256dh, auth: goneSub.auth, lang: 'te' },
          { endpoint: errSub.endpoint, p256dh: errSub.p256dh, auth: errSub.auth, lang: 'hi' },
        ],
      },
      fetcher,
      NOW,
    );
    expect(summary).toEqual({ ok: 1, gone: 1, failed: 1 });

    const remaining = await DB.prepare(
      'SELECT endpoint, fail_count, last_ok_at FROM push_sub ORDER BY endpoint',
    ).all<{ endpoint: string; fail_count: number; last_ok_at: string | null }>();
    expect(remaining.results).toHaveLength(2);
    expect(remaining.results.find((r) => r.endpoint === goneSub.endpoint)).toBeUndefined();
    expect(remaining.results.find((r) => r.endpoint === okSub.endpoint)).toMatchObject({
      fail_count: 0,
      last_ok_at: new Date(NOW).toISOString(),
    });
    expect(remaining.results.find((r) => r.endpoint === errSub.endpoint)).toMatchObject({
      fail_count: 1,
      last_ok_at: null,
    });
  });

  it('SACHET alerts job detects new severe Godavari alerts and deduplicates repeat runs', async () => {
    const sub = await makeSubscriber(200, 'te', ['rjy']);
    await DB.prepare(
      `INSERT INTO push_sub (endpoint, p256dh, auth, lang, topics, created_at)
       VALUES (?, ?, ?, 'te', '["rjy"]', '2027-06-25T00:00:00.000Z')`,
    )
      .bind(sub.endpoint, sub.p256dh, sub.auth)
      .run();

    const pubDate = new Date(NOW - 30 * 60_000).toUTCString();
    const rss = `<rss><channel><item>
      <title>Thunderstorm warning</title>
      <author>(Andhra Pradesh SDMA)</author>
      <link>https://sachet.ndma.gov.in/cap/ap-1.xml</link>
      <guid>sachet-ap-1</guid>
      <pubDate>${pubDate}</pubDate>
    </item></channel></rss>`;
    const cap = `<alert><info>
      <language>en-IN</language>
      <severity>Severe</severity>
      <areaDesc>East Godavari, Rajahmundry</areaDesc>
      <headline>Severe Thunderstorm in East Godavari</headline>
      <instruction>Stay away from river banks.</instruction>
      <expires>${new Date(NOW + 3 * 3600_000).toISOString()}</expires>
    </info></alert>`;

    const pushedUrls: string[] = [];
    const fetcher: typeof fetch = (url) => {
      const target = typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
      if (target.includes('rss_india.xml'))
        return Promise.resolve(new Response(rss, { status: 200 }));
      if (target.includes('ap-1.xml')) return Promise.resolve(new Response(cap, { status: 200 }));
      pushedUrls.push(target);
      return Promise.resolve(new Response(null, { status: 201 }));
    };

    const envCfg = {
      DB,
      FLAG_ALERTS: 'enabled',
      FLAG_PUBLIC_PUSH: 'enabled',
      VAPID_PUBLIC: vapidConfig.publicKey,
      VAPID_PRIVATE: vapidConfig.privateKey,
      VAPID_SUBJECT: vapidConfig.subject,
    };

    const first = await runAlertsJob(envCfg, fetcher, NOW);
    expect(first).toEqual({ status: 'ok', newSevereAlerts: 1, enqueuedBatches: 1 });
    expect(pushedUrls).toEqual([sub.endpoint]);

    // Repeat run sees alert_seen and does not re-push.
    const second = await runAlertsJob(envCfg, fetcher, NOW + 60_000);
    expect(second).toEqual({ status: 'ok', newSevereAlerts: 0, enqueuedBatches: 0 });
    expect(NOW_SEC).toBeGreaterThan(0);
  });
});
