import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { pruneMaplibreCss } from '../../build/pruneMapCss';

const FULL = readFileSync('node_modules/maplibre-gl/dist/maplibre-gl.css', 'utf8');
const gz = (text: string): number => gzipSync(text, { level: 9 }).length;

describe('pruneMaplibreCss', () => {
  it('drops the rules of controls the Map screen never creates', () => {
    const css = pruneMaplibreCss(FULL);
    for (const gone of [
      'maplibregl-ctrl-logo',
      'maplibregl-popup',
      'maplibregl-user-location',
      'maplibregl-ctrl-geolocate',
      'maplibregl-ctrl-fullscreen',
      'maplibregl-ctrl-terrain',
      'maplibregl-ctrl-globe',
      'maplibregl-ctrl-compass',
    ]) {
      expect(css, gone).not.toContain(gone);
    }
  });

  it('keeps everything the Map screen draws', () => {
    const css = pruneMaplibreCss(FULL);
    for (const kept of [
      '.maplibregl-map',
      '.maplibregl-canvas',
      '.maplibregl-marker',
      '.maplibregl-ctrl-group',
      '.maplibregl-ctrl-zoom-in',
      '.maplibregl-ctrl-zoom-out',
      '.maplibregl-ctrl-icon',
      '.maplibregl-ctrl-scale',
      '.maplibregl-ctrl-attrib',
      '.maplibregl-ctrl-top-right',
      '.maplibregl-ctrl-bottom-left',
      '.maplibregl-cooperative-gesture-screen',
    ]) {
      expect(css, kept).toContain(kept);
    }
  });

  it('removes at least 30 percent of the gzip size of the stylesheet', () => {
    expect(gz(pruneMaplibreCss(FULL))).toBeLessThan(gz(FULL) * 0.7);
  });

  it('handles nested rules, quoted braces and selector lists', () => {
    const css =
      '@media (forced-colors:active){.a{color:red}.maplibregl-ctrl-logo{background:url("data:x;{}")}}' +
      '.keep,.maplibregl-popup-tip{margin:0}.maplibregl-popup{top:0}' +
      '@keyframes maplibregl-user-location-dot-pulse{0%{opacity:1}}@keyframes spin{0%{opacity:0}}';
    expect(pruneMaplibreCss(css)).toBe(
      '@media (forced-colors:active){.a{color:red}}.keep{margin:0}@keyframes spin{0%{opacity:0}}',
    );
  });

  it('returns empty text unchanged', () => {
    expect(pruneMaplibreCss('')).toBe('');
  });
});
