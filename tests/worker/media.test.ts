import { describe, expect, it } from 'vitest';
import {
  commonsFileFromUrl,
  handlePublicMedia,
  isValidCommonsFile,
  parseCommonsImageInfo,
  type MediaFetcher,
} from '../../src/routes/media';

const metaBody = (
  license: string,
  thumbUrl = 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/Test.jpg/640px-Test.jpg',
) => ({
  query: {
    pages: [
      {
        imageinfo: [
          {
            thumburl: thumbUrl,
            mime: 'image/jpeg',
            descriptionurl: 'https://commons.wikimedia.org/wiki/File:Test.jpg',
            extmetadata: {
              LicenseShortName: { value: license },
              LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0' },
              Artist: { value: '<a href="//commons.wikimedia.org/wiki/User:Alice">Alice</a>' },
            },
          },
        ],
      },
    ],
  },
});

describe('media helpers', () => {
  it('validates Commons filenames strictly', () => {
    expect(isValidCommonsFile('Godavari Bridge.jpg')).toBe(true);
    expect(isValidCommonsFile('Draksharama temple, Draksharamam.jpg')).toBe(true);
    expect(isValidCommonsFile('../secret.jpg')).toBe(false);
    expect(isValidCommonsFile('a/b.jpg')).toBe(false);
    expect(isValidCommonsFile('script.svg')).toBe(false);
  });

  it('extracts Commons filenames from Wikimedia thumb and original URLs', () => {
    expect(
      commonsFileFromUrl(
        'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/66/Godavari_Bridge.jpg/330px-Godavari_Bridge.jpg',
      ),
    ).toBe('Godavari Bridge.jpg');
    expect(
      commonsFileFromUrl(
        'https://upload.wikimedia.org/wikipedia/commons/f/fb/Sunset_at_Godavri.JPG',
      ),
    ).toBe('Sunset at Godavri.JPG');
    expect(commonsFileFromUrl('https://evil.example/a/b/Test.jpg')).toBeNull();
  });

  it('accepts CC0/PD/CC-BY/CC-BY-SA licences and rejects non-free licences', () => {
    const ok = parseCommonsImageInfo(metaBody('CC BY-SA 4.0'), 'Test.jpg');
    expect(ok).toMatchObject({
      file: 'Test.jpg',
      artist: 'Alice',
      license: 'CC BY-SA 4.0',
    });
    expect(parseCommonsImageInfo(metaBody('Fair use'), 'Test.jpg')).toBeNull();
    expect(parseCommonsImageInfo(metaBody('CC BY-NC 4.0'), 'Test.jpg')).toBeNull();
    expect(
      parseCommonsImageInfo(metaBody('CC0', 'https://evil.example/Test.jpg'), 'Test.jpg'),
    ).toBeNull();
  });
});

describe('GET /api/public/media', () => {
  it('proxies verified CC images with same-origin and immutable cache headers', async () => {
    const fetcher: MediaFetcher = (url) => {
      if (url.startsWith('https://commons.wikimedia.org/')) {
        return Promise.resolve(Response.json(metaBody('CC BY 4.0')));
      }
      return Promise.resolve(
        new Response(new Uint8Array([0xff, 0xd8, 0xff]), {
          status: 200,
          headers: { 'Content-Type': 'image/jpeg' },
        }),
      );
    };
    const res = await handlePublicMedia(
      new URL('https://pushkaramitra.app/api/public/media?file=Test.jpg&w=640'),
      fetcher,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('image/jpeg');
    expect(res.headers.get('Cache-Control')).toContain('immutable');
    expect(res.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
  });

  it('rejects bad query params and non-free licences', async () => {
    const badFile = await handlePublicMedia(
      new URL('https://x.test/api/public/media?file=../bad.jpg&w=640'),
    );
    expect(badFile.status).toBe(400);

    const badWidth = await handlePublicMedia(
      new URL('https://x.test/api/public/media?file=Test.jpg&w=9999'),
    );
    expect(badWidth.status).toBe(400);

    const nonFree = await handlePublicMedia(
      new URL('https://x.test/api/public/media?file=Test.jpg&w=320'),
      () => Promise.resolve(Response.json(metaBody('All rights reserved'))),
    );
    expect(nonFree.status).toBe(404);
  });
});
