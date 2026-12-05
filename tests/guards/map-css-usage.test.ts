import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * web/build/pruneMapCss.ts drops MapLibre's styles for controls the Map screen does not use. If the map
 * code starts using one of them, this guard fails so the styles are restored on purpose, not by accident.
 */
const root = process.cwd();
const mapDir = join(root, 'web', 'src', 'features', 'map');
const mapSources = readdirSync(mapDir)
  .filter((name) => /\.tsx?$/.test(name) && !/\.test\./.test(name))
  .map((name) => readFileSync(join(mapDir, name), 'utf8'))
  .join('\n');

describe('map screen and the pruned MapLibre stylesheet', () => {
  it('does not use a control whose styles are dropped from the build', () => {
    for (const name of [
      'Popup',
      'GeolocateControl',
      'FullscreenControl',
      'TerrainControl',
      'GlobeControl',
      'maplibreLogo',
      'logoPosition',
    ]) {
      expect(mapSources, name).not.toMatch(new RegExp(`\\b${name}\\b`));
    }
    expect(mapSources).not.toMatch(/showCompass:\s*true|visualizePitch:\s*true/);
  });

  it('is wired into the Vite build', () => {
    const config = readFileSync(join(root, 'vite.config.ts'), 'utf8');
    expect(config).toContain('pruneMaplibreCssPlugin()');
  });
});
