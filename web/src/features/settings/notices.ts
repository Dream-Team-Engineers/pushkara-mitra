/**
 * Third-party components shipped in the built app. Licence identifiers come from
 * docs/legal/licence-register.md (checked against the upstream sources on 2026-11-10); the notice
 * text for the fonts ships beside them. Legal review of this list is still open (NEEDS REVIEW).
 */
export interface Notice {
  readonly name: string;
  readonly licence: string;
  /** Same-origin path of the bundled licence text, when one ships with the app. */
  readonly licenceTextPath?: string;
}

export const FONT_NOTICES: readonly Notice[] = [
  { name: 'Roboto', licence: 'SIL OFL 1.1', licenceTextPath: '/fonts/Roboto-OFL.txt' },
  { name: 'Inter', licence: 'SIL OFL 1.1', licenceTextPath: '/fonts/Inter-OFL.txt' },
  {
    name: 'Playfair Display',
    licence: 'SIL OFL 1.1',
    licenceTextPath: '/fonts/PlayfairDisplay-OFL.txt',
  },
  {
    name: 'Noto Sans Telugu',
    licence: 'SIL OFL 1.1',
    licenceTextPath: '/fonts/NotoSansTelugu-OFL.txt',
  },
  {
    name: 'Noto Sans Devanagari',
    licence: 'SIL OFL 1.1',
    licenceTextPath: '/fonts/NotoSansDevanagari-OFL.txt',
  },
  {
    name: 'Noto Sans (map labels)',
    licence: 'SIL OFL 1.1',
    licenceTextPath: '/maps/fonts/OFL.txt',
  },
];

export const SOFTWARE_NOTICES: readonly Notice[] = [
  { name: 'Preact', licence: 'MIT' },
  { name: '@preact/signals', licence: 'MIT' },
  { name: 'MapLibre GL JS', licence: 'BSD-3-Clause' },
  { name: 'PMTiles', licence: 'BSD-3-Clause' },
  { name: 'Protomaps Basemaps (map style)', licence: 'BSD-3-Clause' },
  {
    name: 'Map icons (Protomaps sprites, derived from tangrams icons)',
    licence: 'MIT (per the Protomaps README; licence text to be added)',
  },
  { name: 'Map data © OpenStreetMap contributors', licence: 'ODbL 1.0' },
];

export const DATA_SOURCE_NOTICES: readonly Notice[] = [
  { name: 'Weather: MET Norway Locationforecast 2.0', licence: 'CC BY 4.0' },
  { name: 'Heritage & Landmark Text: Wikipedia', licence: 'CC BY-SA 4.0' },
  {
    name: 'Landmark Photos: Wikimedia Commons contributors',
    licence: 'Per-file CC0 / PD / CC BY / CC BY-SA',
  },
  { name: 'Places, Stays, Transit & Amenities: OpenStreetMap', licence: 'ODbL 1.0' },
  { name: 'Disaster & Weather Warnings: NDMA SACHET / AP SDMA', licence: 'Public domain' },
  {
    name: 'Official Press Releases: Press Information Bureau, Govt. of India',
    licence: 'Attributed reproduction',
  },
];
