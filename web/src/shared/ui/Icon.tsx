/** Original line icons drawn for this app (24 x 24 grid, 2 px stroke). No third-party icon set. */
export type IconName =
  | 'hospital'
  | 'home'
  | 'pass'
  | 'group'
  | 'ghats'
  | 'map'
  | 'stay'
  | 'travel'
  | 'help'
  | 'updates'
  | 'conditions'
  | 'partners'
  | 'settings'
  | 'back'
  | 'globe'
  | 'cloud'
  | 'pause'
  | 'play'
  | 'info'
  | 'phone'
  | 'check'
  | 'lock'
  | 'external'
  | 'close'
  | 'train'
  | 'bus'
  | 'plane'
  | 'temple'
  | 'news'
  | 'bed'
  | 'book'
  | 'chevron'
  | 'car'
  | 'share'
  | 'copy'
  | 'person'
  | 'mail'
  | 'megaphone'
  | 'bulb'
  | 'alert'
  | 'shield'
  | 'trash'
  | 'edit'
  | 'more'
  | 'whatsapp'
  | 'next'
  | 'pin'
  | 'qr'
  | 'bell'
  | 'search'
  | 'layers'
  | 'plus'
  | 'chat'
  | 'calendar'
  | 'dots'
  | 'download'
  | 'bookmark'
  | 'question'
  | 'sunrise'
  | 'moon'
  | 'star'
  | 'lotus'
  | 'clock'
  | 'waves'
  | 'navigate'
  | 'expand'
  | 'shrink'
  | 'food'
  | 'building'
  | 'tent'
  | 'rupee'
  | 'camera';

const PATHS: Readonly<Record<IconName, readonly string[]>> = {
  pin: [
    'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z',
    'M12 7.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z',
  ],
  qr: ['M4 4h7v7H4z', 'M13 4h7v7h-7z', 'M4 13h7v7H4z', 'M14 14h3v3', 'M20 14v6', 'M14 20h3'],
  bell: ['M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z', 'M10 21h4'],
  search: ['M11 5a6 6 0 1 1 0 12 6 6 0 0 1 0-12z', 'M20 20l-4-4'],
  layers: ['M12 3l9 5-9 5-9-5z', 'M3 13l9 5 9-5'],
  plus: ['M12 5v14', 'M5 12h14'],
  chat: ['M4 5h16v11H9l-5 4z'],
  calendar: ['M4 5h16v16H4z', 'M4 10h16', 'M9 3v4', 'M15 3v4'],
  dots: ['M5 12h.01', 'M12 12h.01', 'M19 12h.01'],
  camera: [
    'M3 8a2 2 0 0 1 2-2h2.5l1.5-2h6l1.5 2H19a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
    'M12 9.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z',
  ],
  navigate: ['M20 4l-7 16-2-7-7-2 16-7'],
  expand: ['M4 9V4h5', 'M15 4h5v5', 'M20 15v5h-5', 'M9 20H4v-5'],
  shrink: ['M9 4v5H4', 'M20 9h-5V4', 'M15 20v-5h5', 'M4 15h5v5'],
  food: ['M7 3v18', 'M4 3v5a3 3 0 0 0 6 0V3', 'M18 21V3c-3 2-4 5-4 9h4'],
  download: ['M12 4v11', 'M7 11l5 5 5-5', 'M5 20h14'],
  bookmark: ['M6 4h12v17l-6-4-6 4z'],
  question: [
    'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z',
    'M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7',
    'M12 17v.5',
  ],
  sunrise: [
    'M3 20h18',
    'M7 16a5 5 0 0 1 10 0',
    'M12 5v3',
    'M5 9l2 2',
    'M19 9l-2 2',
    'M2 16h2',
    'M20 16h2',
  ],
  moon: ['M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z'],
  star: ['M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z'],
  lotus: [
    'M12 5c3 3 3 9 0 13-3-4-3-10 0-13z',
    'M12 18C8 19 4 16 3 10c5 0 8 3 9 8z',
    'M12 18c4 1 8-2 9-8-5 0-8 3-9 8z',
  ],
  waves: ['M3 9c3-3 6 3 9 0s6 3 9 0', 'M3 16c3-3 6 3 9 0s6 3 9 0'],
  clock: ['M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z', 'M12 7v5l3 2'],
  home: ['M3 11l9-8 9 8', 'M5 10v10h14V10', 'M10 20v-6h4v6'],
  pass: ['M3 6h18v12H3z', 'M7 10h5', 'M7 14h3', 'M15 11h3', 'M15 15h3'],
  group: [
    'M9 5a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
    'M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6',
    'M17 7a2.5 2.5 0 1 1 0 5',
    'M18 14.2c1.8.7 3 2.4 3 4.8',
  ],
  hospital: ['M9 4h6v5h5v6h-5v5H9v-5H4V9h5z'],
  ghats: ['M3 20h4v-4h4v-4h4V8h6', 'M3 23h18'],
  map: [
    'M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 1 1 13 0c0 5.4-6.5 11-6.5 11z',
    'M12 7.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z',
  ],
  stay: ['M3 18V6', 'M3 14h18v4', 'M21 14v-3a3 3 0 0 0-3-3h-7v6'],
  travel: ['M5 4h14a2 2 0 0 1 2 2v10H3V6a2 2 0 0 1 2-2z', 'M3 11h18', 'M7 20v-4', 'M17 20v-4'],
  help: ['M12 3l10 18H2z', 'M12 10v5', 'M12 18h.01'],
  updates: ['M5 4h12v16H5z', 'M17 8h3v10a2 2 0 0 1-2 2', 'M8 8h6', 'M8 12h6', 'M8 16h4'],
  conditions: ['M3 17a9 9 0 0 1 18 0', 'M12 17l4-5', 'M3 20h18'],
  partners: ['M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.5A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11z'],
  settings: ['M4 7h10', 'M18 7h2', 'M16 5v4', 'M4 17h2', 'M10 17h10', 'M8 15v4'],
  back: ['M15 5l-7 7 7 7'],
  globe: [
    'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
    'M3 12h18',
    'M12 3c3 3 3 15 0 18',
    'M12 3c-3 3-3 15 0 18',
  ],
  cloud: ['M7 18a4 4 0 0 1-.5-8A5.5 5.5 0 0 1 17 8.5 4 4 0 0 1 17 18z'],
  pause: ['M8 5v14', 'M16 5v14'],
  play: ['M8 5l11 7-11 7z'],
  info: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 11v5', 'M12 8h.01'],
  phone: [
    'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z',
  ],
  check: ['M5 12l5 5 9-10'],
  person: ['M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8z', 'M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8'],
  copy: ['M9 9h11v11H9z', 'M5 15H4V4h11v1'],
  share: [
    'M18 3a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
    'M6 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
    'M18 15a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
    'M8.6 10.5l6.8-3.5',
    'M8.6 13.5l6.8 3.5',
  ],
  lock: ['M6 11h12v9H6z', 'M8 11V8a4 4 0 0 1 8 0v3'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  train: [
    'M7 3h10a2 2 0 0 1 2 2v10a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V5a2 2 0 0 1 2-2z',
    'M5 11h14',
    'M8 21l2-3',
    'M16 21l-2-3',
    'M9 15h.01',
    'M15 15h.01',
  ],
  bus: ['M5 4h14a2 2 0 0 1 2 2v11H3V6a2 2 0 0 1 2-2z', 'M3 11h18', 'M7 17v3', 'M17 17v3'],
  plane: ['M2 14l9-2-4-8h2l7 8 5-1a1.5 1.5 0 0 1 0 3l-5-1-7 8H7l4-8-9-1z'],
  temple: [
    'M12 3l3 4H9z',
    'M6 11h12l-2-4H8z',
    'M4 21h16',
    'M6 21V11',
    'M18 21V11',
    'M10 21v-5h4v5',
  ],
  news: ['M4 5h13v14H4z', 'M17 9h3v8a2 2 0 0 1-2 2', 'M7 9h7', 'M7 13h7', 'M7 16h4'],
  building: [
    'M6 21V4h12v17',
    'M3 21h18',
    'M10 8h.01',
    'M14 8h.01',
    'M10 12h.01',
    'M14 12h.01',
    'M10 21v-5h4v5',
  ],
  tent: ['M12 4L3 20h18z', 'M12 11l-4 9', 'M12 11l4 9'],
  rupee: ['M7 4h11', 'M7 9h11', 'M7 4h3a5 5 0 0 1 0 10H7l8 7'],
  bed: ['M3 19V6', 'M3 14h18v5', 'M21 14v-2a3 3 0 0 0-3-3h-8v5'],
  book: ['M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z', 'M5 17a3 3 0 0 1 3-3h11'],
  chevron: ['M6 9l6 6 6-6'],
  car: [
    'M5 16l1.5-6h11L19 16',
    'M3 16h18v3H3z',
    'M7 19v1.5',
    'M17 19v1.5',
    'M7.5 13h.01',
    'M16.5 13h.01',
  ],
  external: ['M14 4h6v6', 'M20 4l-9 9', 'M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5'],
  mail: ['M3 5h18v14H3z', 'M3 7l9 6 9-6'],
  megaphone: ['M3 10v4h4l6 4V6l-6 4z', 'M17 9a4 4 0 0 1 0 6'],
  bulb: [
    'M9 18h6',
    'M10 21h4',
    'M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z',
  ],
  alert: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 8v5', 'M12 16h.01'],
  shield: ['M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z'],
  trash: ['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 13h10l1-13z'],
  edit: ['M4 20h4L19 9l-4-4L4 16z', 'M13 7l4 4'],
  next: ['M9 6l6 6-6 6'],
  more: ['M5 12h.01', 'M12 12h.01', 'M19 12h.01'],
  whatsapp: [
    'M12 3a9 9 0 0 0-7.7 13.6L3 21l4.5-1.2A9 9 0 1 0 12 3z',
    'M9 8.5c0 3.5 3 6.5 6.5 6.5l1-1.5-2-1-1 .8a4.5 4.5 0 0 1-2.3-2.3l.8-1-1-2z',
  ],
};

export function Icon({ name, size = 24 }: { readonly name: IconName; readonly size?: number }) {
  return (
    <svg
      class="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {PATHS[name].map((d) => (
        // Closed shapes carry a class so tinted contexts can add a soft fill (two-tone icons).
        <path key={d} d={d} class={/z$/i.test(d) ? 'icon__fill' : undefined} />
      ))}
    </svg>
  );
}

export function BrandMark({ size = 32 }: { readonly size?: number }) {
  // Temporary logo (owner-supplied artwork, see docs/design/brand/README.md).
  return (
    <img
      class="brand-mark"
      src="/logo-96.png"
      width={size}
      height={size}
      alt="Pushkara Mitra"
      aria-hidden="true"
      decoding="async"
    />
  );
}
