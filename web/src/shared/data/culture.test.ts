import { describe, expect, it } from 'vitest';
import { fetchCulture, isCultureArticle } from './culture';

const ARTICLE = {
  id: 'en-pushkaram',
  lang: 'en',
  title: 'Godavari Pushkaram',
  description: 'Festival on the Godavari',
  extract: 'Held once every 12 years.',
  source: 'Wikipedia (CC BY-SA 4.0)',
  url: 'https://en.wikipedia.org/wiki/Godavari_Pushkaram',
};

const reply =
  (status: number, body: unknown): typeof fetch =>
  () =>
    Promise.resolve(Response.json(body, { status }));

describe('culture client', () => {
  it('validates Wikipedia summaries strictly', () => {
    expect(isCultureArticle(ARTICLE)).toBe(true);
    expect(isCultureArticle({ ...ARTICLE, description: null })).toBe(true);
    expect(isCultureArticle({ ...ARTICLE, url: 'http://en.wikipedia.org/x' })).toBe(false);
    expect(isCultureArticle({ ...ARTICLE, extract: '' })).toBe(false);
    expect(isCultureArticle(null)).toBe(false);
  });

  it('returns summaries, null on 404, and throws on invalid responses', async () => {
    expect(await fetchCulture('en', reply(200, { items: [ARTICLE] }))).toEqual([ARTICLE]);
    expect(await fetchCulture('te', reply(404, {}))).toBeNull();
    await expect(
      fetchCulture('hi', reply(200, { items: [{ ...ARTICLE, url: 'javascript:x' }] })),
    ).rejects.toThrow();
    await expect(fetchCulture('en', reply(503, {}))).rejects.toThrow();
  });
});
