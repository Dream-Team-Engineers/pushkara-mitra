import {
  getVapidConfig,
  importVapidSigningKey,
  MAX_PAYLOAD_BYTES,
  sendEncryptedPush,
  type AlertPushPayload,
  type PushSubscriptionRecord,
  type WebPushEnv,
} from './webPush';

/**
 * Batched Cloudflare Queue producer and consumer for Web Push alert notifications.
 * Enforces:
 * - Batch size of 25 subscriptions per queue message (stays under Worker subrequest limits)
 * - Rate limit of max 1 push per topic per 10 minutes unless severity = 'extreme'
 * - 404/410 subscription cleanup and fail_count increment on transient errors
 */
export const PUSH_BATCH_SIZE = 25;
export const TOPIC_COOLDOWN_MS = 10 * 60 * 1000;

export type SupportedLang = 'te' | 'en' | 'hi';
export type AlertSeverity = 'info' | 'advisory' | 'severe' | 'extreme';

export interface LocalizedAlertText {
  readonly title: string;
  readonly body: string;
}

export interface PushBatchTarget extends PushSubscriptionRecord {
  readonly lang: SupportedLang;
}

export interface PushQueueMessage {
  readonly kind: 'alert-push-batch';
  readonly severity: AlertSeverity;
  readonly url: string;
  readonly payloadsByLang: Readonly<Record<SupportedLang, AlertPushPayload>>;
  readonly targets: readonly PushBatchTarget[];
}

export interface PushDispatchResult {
  readonly enqueuedBatches: number;
  readonly targetedSubscriptions: number;
  readonly skippedTopics: readonly string[];
}

function truncateToPayloadBudget(
  title: string,
  body: string,
  url: string,
  severity: AlertSeverity,
): AlertPushPayload {
  const cleanTitle = title.trim().slice(0, 140);
  let cleanBody = body.trim().slice(0, 600);
  const enc = new TextEncoder();
  while (
    enc.encode(JSON.stringify({ title: cleanTitle, body: cleanBody, url, severity })).length >
      MAX_PAYLOAD_BYTES &&
    cleanBody.length > 0
  ) {
    cleanBody = cleanBody.slice(0, Math.floor(cleanBody.length * 0.8));
  }
  return { title: cleanTitle, body: cleanBody, url, severity };
}

export function buildPayloadsByLang(
  localized: Readonly<Record<SupportedLang, LocalizedAlertText>>,
  url: string,
  severity: AlertSeverity,
): Readonly<Record<SupportedLang, AlertPushPayload>> {
  return {
    te: truncateToPayloadBudget(localized.te.title, localized.te.body, url, severity),
    en: truncateToPayloadBudget(localized.en.title, localized.en.body, url, severity),
    hi: truncateToPayloadBudget(localized.hi.title, localized.hi.body, url, severity),
  };
}

function parseTopics(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((t): t is string => typeof t === 'string');
  } catch {
    return [];
  }
}

export function chunkArray<T>(items: readonly T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    batches.push(items.slice(i, i + size));
  }
  return batches;
}

/**
 * Enqueues push notifications in batches of 25, respecting the 10-minute topic rate limit
 * (bypassed when `severity === 'extreme'`). When `queue` is undefined, sends inline via
 * `processPushBatch` if `env` has VAPID config.
 */
export async function enqueueAlertPush(
  db: D1Database,
  queue: Queue<PushQueueMessage> | undefined,
  env: WebPushEnv,
  input: {
    readonly topics: readonly string[];
    readonly severity: AlertSeverity;
    readonly url: string;
    readonly localized: Readonly<Record<SupportedLang, LocalizedAlertText>>;
  },
  fetcher: typeof fetch = fetch,
  nowMs: number = Date.now(),
): Promise<PushDispatchResult> {
  const requestedTopics = [...new Set(input.topics.map((t) => t.toLowerCase()))];
  if (requestedTopics.length === 0) {
    return { enqueuedBatches: 0, targetedSubscriptions: 0, skippedTopics: [] };
  }

  const nowIso = new Date(nowMs).toISOString();
  const cooldownCutoffIso = new Date(nowMs - TOPIC_COOLDOWN_MS).toISOString();

  const allowedTopics: string[] = [];
  const skippedTopics: string[] = [];

  if (input.severity === 'extreme') {
    allowedTopics.push(...requestedTopics);
  } else {
    const { results: rateRows } = await db
      .prepare('SELECT topic, last_sent_at FROM push_topic_rate')
      .all<{ topic: string; last_sent_at: string }>();
    const rateMap = new Map(rateRows.map((r) => [r.topic, r.last_sent_at]));
    for (const topic of requestedTopics) {
      const last = rateMap.get(topic);
      if (last !== undefined && last > cooldownCutoffIso) {
        skippedTopics.push(topic);
      } else {
        allowedTopics.push(topic);
      }
    }
  }

  if (allowedTopics.length === 0) {
    return { enqueuedBatches: 0, targetedSubscriptions: 0, skippedTopics };
  }

  const { results: allSubs } = await db
    .prepare('SELECT endpoint, p256dh, auth, lang, topics FROM push_sub')
    .all<{
      endpoint: string;
      p256dh: string;
      auth: string;
      lang: SupportedLang;
      topics: string;
    }>();

  const allowedSet = new Set(allowedTopics);
  const matching: PushBatchTarget[] = allSubs
    .filter((sub) => {
      const subTopics = parseTopics(sub.topics);
      return allowedSet.has('all') || subTopics.some((st) => st === 'all' || allowedSet.has(st));
    })
    .map((sub) => ({
      endpoint: sub.endpoint,
      p256dh: sub.p256dh,
      auth: sub.auth,
      lang: sub.lang,
    }));

  if (matching.length === 0) {
    return { enqueuedBatches: 0, targetedSubscriptions: 0, skippedTopics };
  }

  const payloadsByLang = buildPayloadsByLang(input.localized, input.url, input.severity);
  const batches = chunkArray(matching, PUSH_BATCH_SIZE);

  if (queue !== undefined) {
    for (const batch of batches) {
      await queue.send({
        kind: 'alert-push-batch',
        severity: input.severity,
        url: input.url,
        payloadsByLang,
        targets: batch,
      });
    }
  } else {
    for (const batch of batches) {
      await processPushBatch(
        db,
        env,
        {
          kind: 'alert-push-batch',
          severity: input.severity,
          url: input.url,
          payloadsByLang,
          targets: batch,
        },
        fetcher,
        nowMs,
      );
    }
  }

  await db.batch(
    allowedTopics.map((topic) =>
      db
        .prepare(
          `INSERT INTO push_topic_rate (topic, last_sent_at) VALUES (?, ?)
           ON CONFLICT (topic) DO UPDATE SET last_sent_at = excluded.last_sent_at`,
        )
        .bind(topic, nowIso),
    ),
  );

  return {
    enqueuedBatches: batches.length,
    targetedSubscriptions: matching.length,
    skippedTopics,
  };
}

export interface BatchOutcomeSummary {
  readonly ok: number;
  readonly gone: number;
  readonly failed: number;
}

/** Queue consumer handler: sends pushes in the batch, deletes 404/410 rows, increments fail_count on errors. */
export async function processPushBatch(
  db: D1Database,
  env: WebPushEnv,
  message: PushQueueMessage,
  fetcher: typeof fetch = fetch,
  nowMs: number = Date.now(),
): Promise<BatchOutcomeSummary> {
  const config = getVapidConfig(env);
  if (config === null || message.targets.length === 0) {
    return { ok: 0, gone: 0, failed: 0 };
  }

  const signingKey = await importVapidSigningKey(config);
  const nowSeconds = Math.floor(nowMs / 1000);
  const nowIso = new Date(nowMs).toISOString();

  const results = await Promise.all(
    message.targets.map(async (target) => {
      const payload = message.payloadsByLang[target.lang];
      const outcome = await sendEncryptedPush(
        target,
        payload,
        config,
        nowSeconds,
        signingKey,
        fetcher,
      );
      return { endpoint: target.endpoint, outcome };
    }),
  );

  const statements: D1PreparedStatement[] = [];
  let ok = 0;
  let gone = 0;
  let failed = 0;

  for (const r of results) {
    if (r.outcome === 'ok') {
      ok++;
      statements.push(
        db
          .prepare('UPDATE push_sub SET fail_count = 0, last_ok_at = ? WHERE endpoint = ?')
          .bind(nowIso, r.endpoint),
      );
    } else if (r.outcome === 'gone') {
      gone++;
      statements.push(db.prepare('DELETE FROM push_sub WHERE endpoint = ?').bind(r.endpoint));
    } else {
      failed++;
      statements.push(
        db
          .prepare('UPDATE push_sub SET fail_count = fail_count + 1 WHERE endpoint = ?')
          .bind(r.endpoint),
      );
    }
  }

  if (statements.length > 0) {
    await db.batch(statements);
  }
  return { ok, gone, failed };
}
