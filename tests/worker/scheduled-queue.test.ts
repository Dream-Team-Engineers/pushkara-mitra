import { describe, expect, it, vi } from 'vitest';
import worker, { type Env } from '../../src/index';
import type { PushQueueMessage } from '../../src/push/queue';

/** A database that fails the test if anything touches it. */
const untouchedDb = {
  prepare: () => {
    throw new Error('the database must not be used');
  },
  batch: () => {
    throw new Error('the database must not be used');
  },
} as unknown as D1Database;

const controller = (cron: string): ScheduledController => ({
  cron,
  scheduledTime: 0,
  noRetry: () => undefined,
});

const message = (): PushQueueMessage => ({
  kind: 'alert-push-batch',
  severity: 'severe',
  url: '/alerts',
  payloadsByLang: {
    te: { title: 't', body: 'b', url: '/alerts', severity: 'severe' },
    en: { title: 't', body: 'b', url: '/alerts', severity: 'severe' },
    hi: { title: 't', body: 'b', url: '/alerts', severity: 'severe' },
  },
  targets: [],
});

const batchOf = (body: PushQueueMessage) => {
  const ack = vi.fn();
  const retry = vi.fn();
  const retryAll = vi.fn();
  const batch = {
    messages: [{ body, ack, retry }],
    retryAll,
  } as unknown as MessageBatch<PushQueueMessage>;
  return { batch, ack, retry, retryAll };
};

describe('scheduled cron dispatch', () => {
  it.each(['*/15 * * * *', '0 * * * *', '0 */6 * * *'])(
    'does nothing, and writes nothing, for %s when no flag or secret is set',
    async (cron) => {
      const fetcher = vi.spyOn(globalThis, 'fetch');
      await expect(
        worker.scheduled(controller(cron), { DB: untouchedDb }),
      ).resolves.toBeUndefined();
      expect(fetcher).not.toHaveBeenCalled();
      fetcher.mockRestore();
    },
  );

  it('keeps the daily sweep for 30 3 * * * and skips it without a database', async () => {
    await expect(worker.scheduled(controller('30 3 * * *'), {})).resolves.toBeUndefined();
  });
});

describe('push queue consumer', () => {
  it('acknowledges a batch it could process', async () => {
    const { batch, ack, retry } = batchOf(message());
    await worker.queue(batch, { DB: untouchedDb });
    expect(ack).toHaveBeenCalledTimes(1);
    expect(retry).not.toHaveBeenCalled();
  });

  it('asks for a retry of everything when the database is missing', async () => {
    const { batch, ack, retryAll } = batchOf(message());
    await worker.queue(batch, {});
    expect(retryAll).toHaveBeenCalledTimes(1);
    expect(ack).not.toHaveBeenCalled();
  });
});

describe('YouTube content security policy', () => {
  const csp = async (env: Partial<Env>): Promise<string> => {
    const response = await worker.fetch(new Request('https://pushkaramitra.app/healthz'), env);
    return response.headers.get('Content-Security-Policy') ?? '';
  };

  it('allows the privacy-enhanced embed only when FLAG_YOUTUBE is enabled', async () => {
    expect(await csp({ FLAG_YOUTUBE: 'enabled' })).toContain('https://www.youtube-nocookie.com');
    expect(await csp({})).not.toContain('youtube');
  });
});
