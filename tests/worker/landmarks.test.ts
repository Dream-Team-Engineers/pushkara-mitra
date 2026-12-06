import { describe, expect, it } from 'vitest';
import type { Store, Stored } from '../../src/http/edgeCache';
import {
  handlePublicLandmarks,
  type LandmarkCard,
  type LandmarkFetcher,
} from '../../src/routes/landmarks';

const NOW = Date.parse('2026-12-04T12:00:00Z');

const fetcher: LandmarkFetcher = (url) => {
  if (url.startsWith('https://te.wikipedia.org/')) {
    if (url.includes(encodeURIComponent('అంతర్వేది'))) {
      return Promise.resolve(new Response('missing', { status: 404 }));
    }
    return Promise.resolve(
      Response.json({
        title: 'గోదావరి ఆర్చ్ వంతెన',
        description: 'రాజమహేంద్రవరం వంతెన',
        extract: 'గోదావరి నదిపై నిర్మించిన ఆర్చ్ వంతెన.',
        thumbnail: {
          source:
            'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/Archbridgegodavari.JPG/330px-Archbridgegodavari.JPG',
        },
        content_urls: { desktop: { page: 'https://te.wikipedia.org/wiki/Godavari_Arch_Bridge' } },
      }),
    );
  }
  if (url.startsWith('https://en.wikipedia.org/')) {
    return Promise.resolve(
      Response.json({
        title: 'Antarvedi',
        description: 'Pilgrim town',
        extract: 'Famous Narasimha temple at the Godavari confluence.',
        content_urls: { desktop: { page: 'https://en.wikipedia.org/wiki/Antarvedi' } },
      }),
    );
  }
  if (url.startsWith('https://commons.wikimedia.org/')) {
    return Promise.resolve(
      Response.json({
        query: {
          pages: [
            {
              imageinfo: [
                {
                  thumburl:
                    'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/Archbridgegodavari.JPG/640px-Archbridgegodavari.JPG',
                  mime: 'image/jpeg',
                  descriptionurl: 'https://commons.wikimedia.org/wiki/File:Archbridgegodavari.JPG',
                  extmetadata: {
                    LicenseShortName: { value: 'CC BY-SA 4.0' },
                    LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0' },
                    Artist: { value: 'Contributor' },
                  },
                },
              ],
            },
          ],
        },
      }),
    );
  }
  return Promise.resolve(new Response('not found', { status: 404 }));
};

describe('GET /api/public/landmarks', () => {
  it('returns rich cards with proxied Commons photos and English fallback flags', async () => {
    const res = await handlePublicLandmarks(
      new URL('https://pushkaramitra.app/api/public/landmarks?lang=te'),
      fetcher,
      null,
      () => NOW,
    );
    expect(res.status).toBe(200);
    const body = await res.json<{ items: LandmarkCard[] }>();
    expect(body.items.length).toBeGreaterThan(0);
    const first = body.items[0];
    expect(first?.image?.src).toMatch(/^\/api\/public\/media\?file=/);
    const antarvedi = body.items.find((item) => item.id === 'antarvedi');
    expect(antarvedi?.langFallback).toBe(true);
    expect(antarvedi?.lang).toBe('en');
  });

  it('rejects bad queries and serves cached data on outage', async () => {
    expect(
      (await handlePublicLandmarks(new URL('https://x.test/api/public/landmarks?lang=fr'), fetcher))
        .status,
    ).toBe(400);

    let held: Stored<readonly LandmarkCard[]> | null = null;
    const store: Store<readonly LandmarkCard[]> = {
      read: () => Promise.resolve(held),
      write: (entry) => {
        held = entry;
        return Promise.resolve();
      },
    };
    await handlePublicLandmarks(
      new URL('https://x.test/api/public/landmarks?lang=en'),
      fetcher,
      { en: store },
      () => NOW,
    );
    const outage = await handlePublicLandmarks(
      new URL('https://x.test/api/public/landmarks?lang=en'),
      () => Promise.reject(new Error('down')),
      { en: store },
      () => NOW + 25 * 60 * 60 * 1000,
    );
    expect(outage.status).toBe(200);
  });
});
