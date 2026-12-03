import { describe, expect, it } from 'vitest';
import type { Store, Stored } from '../../src/http/edgeCache';
import {
  handlePublicCulture,
  parseWikiSummary,
  type CultureArticle,
  type CultureFetcher,
  type CultureTopic,
} from '../../src/routes/culture';

const NOW = Date.parse('2026-12-03T10:00:00Z');
const summary = (title: string, extract: string, page?: string) =>
  JSON.stringify({
    title,
    description: 'Festival on the Godavari',
    extract,
    content_urls: page === undefined ? undefined : { desktop: { page } },
  });

describe('parseWikiSummary', () => {
  const topic: CultureTopic = { id: 'pushkaram', lang: 'en', slug: 'Godavari_Pushkaram' };

  it('extracts plain text fields and validates wikipedia.org https links', () => {
    const good = parseWikiSummary(
      JSON.parse(
        summary(
          'Godavari Pushkaram',
          'Held once every 12 years.',
          'https://en.wikipedia.org/wiki/Godavari_Pushkaram',
        ),
      ),
      topic,
    );
    expect(good).toEqual({
      id: 'en-pushkaram',
      lang: 'en',
      title: 'Godavari Pushkaram',
      description: 'Festival on the Godavari',
      extract: 'Held once every 12 years.',
      source: 'Wikipedia (CC BY-SA 4.0)',
      url: 'https://en.wikipedia.org/wiki/Godavari_Pushkaram',
    });

    const badLink = parseWikiSummary(
      JSON.parse(summary('Godavari Pushkaram', 'Summary text', 'https://evil.example/x')),
      topic,
    );
    expect(badLink?.url).toBe('https://en.wikipedia.org/wiki/Godavari_Pushkaram');
  });

  it('drops summaries missing a title or extract', () => {
    expect(parseWikiSummary({ title: 'Only title' }, topic)).toBeNull();
    expect(parseWikiSummary(null, topic)).toBeNull();
  });
});

describe('GET /api/public/culture', () => {
  const serve: CultureFetcher = (endpoint) =>
    endpoint.includes('Dowleswaram')
      ? Promise.resolve(new Response('missing', { status: 404 }))
      : Promise.resolve(
          new Response(summary('Godavari Pushkaram', 'Sacred festival of the river.')),
        );

  it('fetches curated topics per locale, survives partial failures, and caches for 24h', async () => {
    const res = await handlePublicCulture(
      new URL('https://pushkaramitra.app/api/public/culture?lang=en'),
      serve,
      null,
      () => NOW,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toContain('max-age=300');
    const body = await res.json<{ kind: string; lang: string; items: CultureArticle[] }>();
    expect(body.kind).toBe('culture');
    expect(body.lang).toBe('en');
    expect(body.items).toHaveLength(3);
  });

  it('rejects invalid locales or unexpected query params', async () => {
    expect(
      (await handlePublicCulture(new URL('https://x.test/api/public/culture?lang=fr'), serve))
        .status,
    ).toBe(400);
    expect(
      (await handlePublicCulture(new URL('https://x.test/api/public/culture?q=1'), serve)).status,
    ).toBe(400);
  });

  it('reuses fresh cache and falls back to cached copy during an outage', async () => {
    let held: Stored<readonly CultureArticle[]> | null = null;
    const store: Store<readonly CultureArticle[]> = {
      read: () => Promise.resolve(held),
      write: (entry) => {
        held = entry;
        return Promise.resolve();
      },
    };
    await handlePublicCulture(
      new URL('https://x.test/api/public/culture?lang=te'),
      serve,
      { te: store },
      () => NOW,
    );
    const cached = await handlePublicCulture(
      new URL('https://x.test/api/public/culture?lang=te'),
      () => Promise.reject(new Error('down')),
      { te: store },
      () => NOW + 60_000,
    );
    expect(cached.status).toBe(200);
    const stale = await handlePublicCulture(
      new URL('https://x.test/api/public/culture?lang=te'),
      () => Promise.reject(new Error('down')),
      { te: store },
      () => NOW + 25 * 60 * 60 * 1000,
    );
    expect(stale.status).toBe(200);
  });
});
