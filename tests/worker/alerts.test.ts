import { describe, expect, it } from 'vitest';
import type { Store, Stored } from '../../src/http/edgeCache';
import {
  handlePublicAlerts,
  parseAlerts,
  parseCapXml,
  type Alert,
  type AlertFetcher,
} from '../../src/routes/alerts';

const NOW = Date.parse('2026-11-27T18:00:00Z');
const ON = { FLAG_ALERTS: 'enabled' };
const url = new URL('https://pushkaramitra.app/api/public/alerts');

const item = (
  title: string,
  id: string,
  date = 'Fri, 27 Nov 2026 16:45:53 GMT',
  issuer = 'Andhra Pradesh SDMA',
  link = `https://sachet.ndma.gov.in/cap_public_website/FetchXMLFile?identifier=${id}`,
): string =>
  `<item><title>${title}</title><description/><link>${link}</link>` +
  `<author>controlroom@ndma.gov.in (${issuer})</author><guid isPermaLink="false">${id}</guid>` +
  `<pubDate>${date}</pubDate></item>`;
const rss = (...items: string[]): string => `<rss><channel>${items.join('')}</channel></rss>`;
const serve =
  (body: string, status = 200): AlertFetcher =>
  () =>
    Promise.resolve(new Response(body, { status }));

describe('parseAlerts', () => {
  it('keeps recent Andhra Pradesh items, newest first, one per text', () => {
    const alerts = parseAlerts(
      rss(
        item('Lightning', '1', 'Fri, 27 Nov 2026 15:00:00 GMT'),
        item('Lightning', '2'),
        item('Heavy rain', '3', 'Fri, 27 Nov 2026 17:00:00 GMT'),
        item('Elsewhere', '4', undefined, 'Karnataka SDMA'),
        item('Too old', '5', 'Fri, 27 Nov 2026 09:00:00 GMT'),
        item('Bad link', '6', undefined, undefined, 'https://example.org/x'),
        item('Future', '7', 'Sat, 28 Nov 2026 09:00:00 GMT'),
      ),
      NOW,
    );
    expect(alerts.map((a) => [a.id, a.title])).toEqual([
      ['3', 'Heavy rain'],
      ['2', 'Lightning'],
    ]);
  });

  it('removes markup from the text', () => {
    const [alert] = parseAlerts(rss(item('&lt;b&gt;Rain&lt;/b&gt; &amp; wind', '1')), NOW);
    expect(alert?.title).toBe('Rain & wind');
  });
});

describe('GET /api/public/alerts', () => {
  it('is off, and asks nobody, unless the flag is exactly enabled', async () => {
    let calls = 0;
    const counting: AlertFetcher = () => {
      calls += 1;
      return Promise.resolve(new Response(rss()));
    };
    for (const env of [{}, { FLAG_ALERTS: 'true' }]) {
      expect((await handlePublicAlerts(url, env, counting)).status).toBe(404);
    }
    expect(calls).toBe(0);
  });

  it('says "none" only when the feed was really read', async () => {
    const empty = await handlePublicAlerts(url, ON, serve(rss()), null, () => NOW);
    expect(empty.status).toBe(200);
    expect(await empty.json()).toMatchObject({ kind: 'alerts', items: [] });
    for (const broken of [serve('<html>blocked</html>'), serve(rss(), 503)]) {
      expect((await handlePublicAlerts(url, ON, broken)).status).toBe(404);
    }
  });

  it('refuses a query string and reuses a fresh answer', async () => {
    const query = new URL(`${url.href}?state=AP`);
    expect((await handlePublicAlerts(query, ON, serve(rss()))).status).toBe(400);
    let held: Stored<readonly Alert[]> | null = null;
    const store: Store<readonly Alert[]> = {
      read: () => Promise.resolve(held),
      write: (entry) => {
        held = entry;
        return Promise.resolve();
      },
    };
    await handlePublicAlerts(url, ON, serve(rss(item('Rain', '1'))), store, () => NOW);
    const again = await handlePublicAlerts(url, ON, serve('', 500), store, () => NOW + 60_000);
    expect(await again.json()).toMatchObject({ items: [{ id: '1' }] });
  });

  it('enriches alerts from CAP 1.2 XML and drops expired or distant districts', async () => {
    const capXml = (area: string, expires: string) =>
      `<alert><info><language>en-IN</language><severity>Severe</severity>` +
      `<headline>Heavy rain alert</headline><description>Expect 60 mm rain.</description>` +
      `<instruction>Avoid riverbank steps.</instruction><expires>${expires}</expires>` +
      `<area><areaDesc>${area}</areaDesc></area></info></alert>`;

    const capFetcher: AlertFetcher = (target) => {
      if (target.includes('rss_india')) {
        return Promise.resolve(
          new Response(
            rss(item('Keep me', 'keep'), item('Expired', 'exp'), item('Far away', 'far')),
          ),
        );
      }
      if (target.includes('identifier=keep')) {
        return Promise.resolve(
          new Response(capXml('East Godavari, Kovvur', '2026-11-27T21:00:00Z')),
        );
      }
      if (target.includes('identifier=exp')) {
        return Promise.resolve(new Response(capXml('East Godavari', '2026-11-27T17:00:00Z')));
      }
      return Promise.resolve(new Response(capXml('Anantapur, Kurnool', '2026-11-27T21:00:00Z')));
    };

    const res = await handlePublicAlerts(url, ON, capFetcher, null, () => NOW);
    const body = await res.json<{ items: Alert[] }>();
    expect(body.items).toHaveLength(1);
    expect(body.items[0]).toMatchObject({
      id: 'keep',
      title: 'Heavy rain alert',
      severity: 'severe',
      area: 'East Godavari, Kovvur',
      instruction: 'Avoid riverbank steps.',
    });
    expect(parseCapXml('<rss/>', NOW)).toBeNull();
  });
});
