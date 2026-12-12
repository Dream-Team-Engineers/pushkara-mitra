import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { listCodeFiles, readCode } from './frontend-scan';
import { stripComments } from './scan';

/**
 * Content and egress guard for web/src (ADR 0011, docs/frontend/architecture-blueprint.md).
 * docs/content/*.json is NEEDS_REVIEW and must never reach the app, and the app must not
 * hard-code links to external sites or load third-party assets (CSP is 'self' only).
 */
const ROOT = join(import.meta.dirname, '..', '..', 'web', 'src');
const files = readCode(ROOT, listCodeFiles(ROOT));
const production = files.filter((file) => !/\.test\.tsx?$/.test(file.path));

describe('frontend content guard', () => {
  it('finds frontend code to scan', () => {
    expect(production.length).toBeGreaterThan(5);
  });

  it('never imports from docs/content or the repo-level content folders', () => {
    const offenders = files
      .filter((file) => /docs\/content|\.\.\/\.\.\/\.\.\/docs/.test(stripComments(file.source)))
      .map((file) => file.path);
    expect(offenders).toEqual([]);
  });

  /**
   * Owner decision 2026-11-15 (ADR 0008, OQ-030): Google sign-in. This file may name Google's sign-in
   * script and nothing else; the Worker's Content-Security-Policy allows only that origin path, and only
   * where GOOGLE_CLIENT_ID is configured (staging first).
   */
  const EXTERNAL_URL_ALLOW_LIST: Readonly<Record<string, readonly string[]>> = {
    'shared/auth/google.ts': ['https://accounts.google.com/gsi/client'],
    // Owner request 2026-11-29: Share App falls back to WhatsApp's public share link.
    'shared/ui/shareApp.ts': ['https://wa.me/'],
    /**
     * Owner request 2026-11-19: outbound source links for travel, stay, culture and maps. Every URL
     * is a page the agent opened or is marked "not yet checked" on screen. Links open in a new tab;
     * the page CSP is unchanged because nothing is fetched from these hosts.
     */
    /** Map attribution link (OpenStreetMap licence page), shown on the map as the ODbL requires. */
    'features/map/mapStyle.ts': ['https://www.openstreetmap.org/copyright'],
    /** Travel guide source links (OQ-055): the district How to Reach page and APSRTC, opened in a new tab. */
    /** Tourism specials: Google Maps directions by place name and the Wikimedia Commons photo pages (credit links). */
    'shared/data/tourism.ts': [
      'https://www.google.com/maps/dir/?api=1&destination=',
      'https://commons.wikimedia.org/wiki/File:',
    ],
    'shared/data/travelGuide.ts': [
      'https://eastgodavari.ap.gov.in/how-to-reach/',
      'https://www.apsrtconline.in/',
      'https://www.incredibleindia.gov.in/en/andhra-pradesh/rajahmundry',
      'https://en.wikipedia.org/wiki/Rajahmundry_railway_station',
      'https://en.wikipedia.org/wiki/Godavari_railway_station',
      'https://en.wikipedia.org/wiki/Rajahmundry_bus_station',
    ],
    /** Weather credit link: MET Norway's crediting page, shown with the weather (CC BY 4.0, OQ-049). */
    'shared/data/weather.ts': [
      'https://www.met.no/en/free-meteorological-data/Licensing-and-crediting',
    ],
    'shared/data/sourceLinks.ts': [
      'https://www.irctc.co.in/',
      'https://www.apsrtconline.in/',
      'https://www.aai.aero/',
      'https://eastgodavari.ap.gov.in/godavari-pushkaralu-2027/',
      'https://eastgodavari.ap.gov.in/Hotels',
      'https://eastgodavari.ap.gov.in/religious-tourism/',
      'https://eastgodavari.ap.gov.in/cultural-tourism/',
      'https://en.wikipedia.org/wiki/Godavari_Pushkaram',
      'https://www.openstreetmap.org/search?query=',
      'https://www.openstreetmap.org/?mlat=',
      // Owner choice 2026-12-08: Get Directions opens Google Maps with the destination only.
      'https://www.google.com/maps/dir/?api=1&destination=',
      // Owner request 2026-12-09: a place-name search link to Google Maps (name only, no position).
      'https://www.google.com/maps/search/?api=1&query=',
    ],
    'shared/ui/YouTubeEmbed.tsx': ['https://www.youtube-nocookie.com/embed/'],
  };

  it('hard-codes no external URLs in application code', () => {
    const offenders = production
      .filter((file) => /https?:\/\//.test(stripComments(file.source)))
      .filter((file) => !(file.path in EXTERNAL_URL_ALLOW_LIST))
      .map((file) => file.path);
    expect(offenders).toEqual([]);
  });

  it('lets the allow-listed files name only the URLs they are approved for', () => {
    for (const [path, allowed] of Object.entries(EXTERNAL_URL_ALLOW_LIST)) {
      const file = production.find((candidate) => candidate.path === path);
      const urls = [...stripComments(file?.source ?? '').matchAll(/https?:\/\/[^'"`\s)]+/g)].map(
        (match) => match[0],
      );
      expect(urls.length).toBeGreaterThan(0);
      for (const url of urls) expect(allowed).toContain(url);
    }
  });

  it('keeps the scanner honest', () => {
    expect(/https?:\/\//.test(stripComments("const a = 'https://example.org';"))).toBe(true);
    expect(/https?:\/\//.test(stripComments('// https://example.org\nconst a = 1;'))).toBe(false);
    expect(/docs\/content/.test(stripComments("import x from '../docs/content/a.json';"))).toBe(
      true,
    );
  });
});
