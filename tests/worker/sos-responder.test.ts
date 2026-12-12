import { describe, expect, it, vi } from 'vitest';
import worker from '../../src/index';
import { remindUnacknowledgedSos } from '../../src/sos/escalation';
import {
  sosResponder,
  sosResponderConfig,
  sosText,
  type SosAlert,
  type SosFetcher,
} from '../../src/sos/responder';

/** SOS delivery to a responder (ADR 0015). Synthetic receivers and references only. */
const SECRET = 'synthetic'.repeat(4); // 36 characters, low entropy, never a real key
const ALERT: SosAlert = {
  reference: 'abcdefghijklmnopqrstuvwxyz',
  category: 'medical',
  createdAt: '2026-12-11T12:00:00.000Z',
  reminder: false,
};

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

describe('who receives an SOS is configuration, not code', () => {
  it('needs an https address and, for the signed format, a long secret', () => {
    expect(sosResponderConfig({})).toBeNull();
    expect(sosResponderConfig({ SOS_RESPONDER_URL: 'http://r.example.test/x' })).toBeNull();
    expect(
      sosResponderConfig({
        SOS_RESPONDER_URL: 'https://u:p@r.example.test/x',
        SOS_RESPONDER_FORMAT: 'text',
      }),
    ).toBeNull();
    expect(sosResponderConfig({ SOS_RESPONDER_URL: 'https://r.example.test/x' })).toBeNull();
    expect(
      sosResponderConfig({
        SOS_RESPONDER_URL: 'https://r.example.test/x',
        SOS_RESPONDER_SECRET: 'short',
      }),
    ).toBeNull();
    expect(
      sosResponderConfig({
        SOS_RESPONDER_URL: 'https://r.example.test/x',
        SOS_RESPONDER_FORMAT: 'sms',
      }),
    ).toBeNull();
    expect(
      sosResponderConfig({
        SOS_RESPONDER_URL: 'https://r.example.test/x',
        SOS_RESPONDER_SECRET: SECRET,
      }),
    ).toEqual({ url: 'https://r.example.test/x', format: 'json', secret: SECRET });
    expect(
      sosResponderConfig({
        SOS_RESPONDER_URL: 'https://r.example.test/x',
        SOS_RESPONDER_FORMAT: 'text',
      }),
    ).toEqual({ url: 'https://r.example.test/x', format: 'text', secret: null });
  });

  it('signs the json body so the receiver can check it came from this app', async () => {
    const seen: { body: string; headers: Headers }[] = [];
    const fetcher: SosFetcher = (_url, init) => {
      seen.push({ body: init.body as string, headers: new Headers(init.headers) });
      return Promise.resolve(new Response(null, { status: 204 }));
    };
    const send = sosResponder(
      { url: 'https://r.example.test/x', format: 'json', secret: SECRET },
      fetcher,
      () => 1_765_000_000,
    );
    expect(await send(ALERT)).toBe(true);
    const [{ body, headers }] = seen as [{ body: string; headers: Headers }];
    expect(JSON.parse(body)).toEqual({ kind: 'sos', version: 1, ...ALERT });
    expect(headers.get('X-Pushkara-Timestamp')).toBe('1765000000');
    expect(headers.get('X-Pushkara-Signature')).toBe(
      `sha256=${await hmacHex(SECRET, `1765000000.${body}`)}`,
    );
  });

  it('sends a plain message that says no location comes with it', () => {
    const text = sosText({ ...ALERT, reminder: true });
    expect(text).toContain('Reminder, not yet acknowledged: Medical help');
    expect(text).toContain('17:30 IST, 11 Dec');
    expect(text).toContain('No location or contact details');
  });

  it('reports a refusal, a redirect, a timeout or an error as not delivered', async () => {
    const config = { url: 'https://r.example.test/x', format: 'text' as const, secret: null };
    for (const fetcher of [
      () => Promise.resolve(new Response('no', { status: 403 })),
      () =>
        Promise.resolve(new Response(null, { status: 302, headers: { Location: 'https://x' } })),
      () => Promise.reject(new Error('timeout')),
    ] satisfies SosFetcher[]) {
      expect(await sosResponder(config, fetcher)(ALERT)).toBe(false);
    }
  });
});

describe('reminders until a staff member acknowledges', () => {
  it('re-sends reports from 10 minutes to 2 hours old as reminders', async () => {
    const now = Date.parse('2026-12-11T12:00:00.000Z');
    const asked: [string, string, number][] = [];
    const repo = {
      listUnacknowledgedSos: (since: string, until: string, limit: number) => {
        asked.push([since, until, limit]);
        return Promise.resolve([
          { id: 'a'.repeat(26), category: 'lost' as const, createdAt: '2026-12-11T11:00:00.000Z' },
          { id: 'b'.repeat(26), category: 'crowd' as const, createdAt: '2026-12-11T11:40:00.000Z' },
        ]);
      },
    };
    const sent: SosAlert[] = [];
    const delivered = await remindUnacknowledgedSos(
      repo,
      (alert) => {
        sent.push(alert);
        return Promise.resolve(alert.category === 'lost');
      },
      now,
    );
    expect(asked).toEqual([['2026-12-11T10:00:00.000Z', '2026-12-11T11:50:00.000Z', 20]]);
    expect(sent.every((alert) => alert.reminder)).toBe(true);
    expect(sent.map((alert) => alert.reference)).toEqual(['a'.repeat(26), 'b'.repeat(26)]);
    expect(delivered).toBe(1);
  });

  it('the 15-minute cron sends nothing while SOS is off or has no responder', async () => {
    const fetcher = vi.spyOn(globalThis, 'fetch');
    const db = {
      prepare: () => {
        throw new Error('the database must not be used');
      },
    } as unknown as D1Database;
    const controller = {
      cron: '*/15 * * * *',
      scheduledTime: Date.UTC(2026, 11, 11, 12, 15),
      noRetry: () => undefined,
    };
    await worker.scheduled(controller, { DB: db, FLAG_SOS: 'enabled' });
    await worker.scheduled(controller, {
      DB: db,
      SOS_RESPONDER_URL: 'https://r.example.test/x',
      SOS_RESPONDER_FORMAT: 'text',
    });
    expect(fetcher).not.toHaveBeenCalled();
    fetcher.mockRestore();
  });
});
