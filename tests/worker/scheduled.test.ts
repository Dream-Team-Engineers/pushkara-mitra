import { describe, expect, it, vi } from 'vitest';
import worker, { type Env } from '../../src/index';

/** A database that fails the test if anything touches it. */
const untouchedDb = {
  prepare: () => {
    throw new Error('the database must not be used');
  },
  batch: () => {
    throw new Error('the database must not be used');
  },
} as unknown as D1Database;

const controller = (cron: string, scheduledTime = 0): ScheduledController => ({
  cron,
  scheduledTime,
  noRetry: () => undefined,
});

describe('scheduled cron dispatch', () => {
  it.each([
    ['a quarter-hour run', Date.UTC(2026, 11, 5, 3, 15)],
    ['an on-the-hour run', Date.UTC(2026, 11, 5, 4, 0)],
    ['a sixth-hour run', Date.UTC(2026, 11, 5, 6, 0)],
  ])(
    'does nothing, and writes nothing, for %s when no flag or secret is set',
    async (_label, at) => {
      const fetcher = vi.spyOn(globalThis, 'fetch');
      await expect(
        worker.scheduled(controller('*/15 * * * *', at), { DB: untouchedDb }),
      ).resolves.toBeUndefined();
      expect(fetcher).not.toHaveBeenCalled();
      fetcher.mockRestore();
    },
  );

  it('keeps the daily sweep for 30 3 * * * and skips it without a database', async () => {
    await expect(worker.scheduled(controller('30 3 * * *'), {})).resolves.toBeUndefined();
  });
});

describe('no queue or browser push', () => {
  it('exports no queue consumer and routes no push path', async () => {
    expect('queue' in worker).toBe(false);
    for (const path of ['/api/push/config', '/api/push/subscribe']) {
      const response = await worker.fetch(new Request(`https://pushkaramitra.app${path}`), {});
      expect(response.status).toBe(404);
    }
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
