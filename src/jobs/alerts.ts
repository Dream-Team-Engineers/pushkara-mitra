import { envFlags } from '../flags';
import { enqueueAlertPush, type AlertSeverity, type PushQueueMessage } from '../push/queue';
import type { WebPushEnv } from '../push/webPush';
import { parseAlerts, parseCapXml, type Alert } from '../routes/alerts';

/**
 * Cron job: checks NDMA SACHET CAP alerts for Godavari districts.
 * When a new severe or extreme alert is seen, stores its id in `alert_seen` and enqueues
 * localized Web Push batches to `PUSH_QUEUE` (25 subscriptions per batch).
 */
const SACHET_FEED_URL = 'https://sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml';
const FETCH_TIMEOUT_MS = 6000;
const MAX_BYTES = 700_000;
const MAX_CAP_FETCH = 4;

export interface AlertsJobEnv extends WebPushEnv {
  readonly DB?: D1Database | undefined;
  readonly FLAG_ALERTS?: string | undefined;
  readonly PUSH_QUEUE?: Queue<PushQueueMessage> | undefined;
}

export interface AlertsJobResult {
  readonly status: 'skipped' | 'ok' | 'error';
  readonly newSevereAlerts: number;
  readonly enqueuedBatches: number;
}

export function topicsForArea(area: string | undefined): string[] {
  if (area === undefined || area.trim() === '') return ['all'];
  const lower = area.toLowerCase();
  const topics = new Set<string>(['all']);
  if (
    lower.includes('rajahmundry') ||
    lower.includes('rajamahendravaram') ||
    lower.includes('east godavari')
  ) {
    topics.add('rjy');
  }
  if (lower.includes('kovvur') || lower.includes('west godavari')) {
    topics.add('kovvur');
  }
  if (lower.includes('dowleswaram')) {
    topics.add('dowleswaram');
  }
  if (lower.includes('narsapur')) {
    topics.add('narsapur');
  }
  return [...topics];
}

function mapSeverity(sev: Alert['severity']): AlertSeverity {
  if (sev === 'extreme') return 'extreme';
  if (sev === 'severe') return 'severe';
  if (sev === 'moderate') return 'advisory';
  return 'info';
}

export async function runAlertsJob(
  env: AlertsJobEnv,
  fetcher: typeof fetch = fetch,
  nowMs: number = Date.now(),
): Promise<AlertsJobResult> {
  const db = env.DB;
  if (db === undefined || !envFlags(env).isEnabled('alerts')) {
    return { status: 'skipped', newSevereAlerts: 0, enqueuedBatches: 0 };
  }

  const nowIso = new Date(nowMs).toISOString();
  try {
    const upstream = await fetcher(SACHET_FEED_URL, {
      headers: { Accept: 'application/rss+xml, application/xml, text/xml' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    const xml = upstream.ok ? (await upstream.text()).slice(0, MAX_BYTES) : '';
    if (!xml.includes('<channel>')) {
      await db
        .prepare(
          'INSERT INTO fetch_log (source, status, rows_ok, rows_skipped, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .bind('sachet:alerts', 'error', 0, 0, 'SACHET RSS feed unavailable', nowIso)
        .run();
      return { status: 'error', newSevereAlerts: 0, enqueuedBatches: 0 };
    }

    const candidates = parseAlerts(xml, nowMs).slice(0, MAX_CAP_FETCH);
    let newSevereAlerts = 0;
    let enqueuedBatches = 0;

    for (const candidate of candidates) {
      let enriched: Alert = candidate;
      try {
        const capRes = await fetcher(candidate.url, {
          headers: { Accept: 'application/xml, text/xml' },
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        if (capRes.ok) {
          const cap = parseCapXml((await capRes.text()).slice(0, 120_000), nowMs);
          if (cap === null) continue;
          if (cap.expired || !cap.relevantArea) continue;
          enriched = {
            ...candidate,
            ...(cap.headline !== undefined && cap.headline.length > 0
              ? { title: cap.headline }
              : {}),
            ...(cap.severity === undefined ? {} : { severity: cap.severity }),
            ...(cap.area === undefined ? {} : { area: cap.area }),
            ...(cap.description === undefined ? {} : { description: cap.description }),
            ...(cap.instruction === undefined ? {} : { instruction: cap.instruction }),
          };
        }
      } catch {
        continue;
      }

      if (enriched.severity !== 'severe' && enriched.severity !== 'extreme') continue;

      const inserted = await db
        .prepare(
          'INSERT OR IGNORE INTO alert_seen (alert_id, severity, pushed_at) VALUES (?, ?, ?)',
        )
        .bind(enriched.id, enriched.severity, nowIso)
        .run();
      if (inserted.meta.changes !== 1) continue;

      newSevereAlerts++;
      const mapped = mapSeverity(enriched.severity);
      const body = enriched.instruction ?? enriched.description ?? enriched.title;
      const prefixEn = mapped === 'extreme' ? 'Extreme Alert' : 'Severe Alert';
      const prefixTe = mapped === 'extreme' ? 'అత్యవసర హెచ్చరిక' : 'తీవ్ర హెచ్చరిక';
      const prefixHi = mapped === 'extreme' ? 'अत्यंत गंभीर अलर्ट' : 'गंभीर अलर्ट';

      const dispatch = await enqueueAlertPush(
        db,
        env.PUSH_QUEUE,
        env,
        {
          topics: topicsForArea(enriched.area),
          severity: mapped,
          url: '/#/alerts',
          localized: {
            en: { title: `${prefixEn}: ${enriched.title}`, body },
            te: { title: `${prefixTe}: ${enriched.title}`, body },
            hi: { title: `${prefixHi}: ${enriched.title}`, body },
          },
        },
        fetcher,
        nowMs,
      );
      enqueuedBatches += dispatch.enqueuedBatches;
    }

    await db
      .prepare(
        'INSERT INTO fetch_log (source, status, rows_ok, rows_skipped, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .bind(
        'sachet:alerts',
        'ok',
        newSevereAlerts,
        0,
        `enqueuedBatches=${String(enqueuedBatches)}`,
        nowIso,
      )
      .run();

    return { status: 'ok', newSevereAlerts, enqueuedBatches };
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 200) : 'alerts job failed';
    await db
      .prepare(
        'INSERT INTO fetch_log (source, status, rows_ok, rows_skipped, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .bind('sachet:alerts', 'error', 0, 0, msg, nowIso)
      .run();
    return { status: 'error', newSevereAlerts: 0, enqueuedBatches: 0 };
  }
}
