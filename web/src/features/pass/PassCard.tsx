import { t } from '../../shared/i18n/i18n';
import { Icon } from '../../shared/ui/Icon';

const CELLS = 25;
const FINDERS = [
  [0, 0],
  [CELLS - 7, 0],
  [0, CELLS - 7],
] as const;

function inFinder(x: number, y: number): boolean {
  return FINDERS.some(([fx, fy]) => x >= fx - 1 && x <= fx + 7 && y >= fy - 1 && y <= fy + 7);
}

/** A fixed pattern that looks like the design's code. It encodes nothing, so no gate can read it. */
const PATTERN: string = Array.from({ length: CELLS * CELLS }, (_, i) => {
  const x = i % CELLS;
  const y = Math.floor(i / CELLS);
  const on = !inFinder(x, y) && (x * 7 + y * 13 + x * y * 3) % 5 < 2;
  return on ? `M${String(x)} ${String(y)}h1v1h-1z` : '';
}).join('');

/** The pass card of the design, drawn with real text so that it stays sharp at every size. */
export function PassCard() {
  return (
    <figure class="fg-passcard" aria-label={t('fg.pass.cardAlt')}>
      <img src="/design/logo.webp" width={150} height={117} alt="" aria-hidden="true" />
      <p class="fg-passcard__title">{t('fg.pass.title')}</p>
      <svg
        class="fg-passcard__qr"
        viewBox={`0 0 ${String(CELLS)} ${String(CELLS)}`}
        aria-hidden="true"
        focusable="false"
        shape-rendering="crispEdges"
      >
        <path d={PATTERN} fill="currentColor" />
        {FINDERS.map(([x, y]) => (
          <g key={`${String(x)}-${String(y)}`}>
            <path
              d={`M${String(x)} ${String(y)}h7v7h-7zM${String(x + 1)} ${String(y + 1)}v5h5v-5z`}
              fill="currentColor"
              fill-rule="evenodd"
            />
            <rect x={x + 2} y={y + 2} width="3" height="3" fill="currentColor" />
          </g>
        ))}
      </svg>
      <p class="fg-passcard__id">PM2027A98453</p>
      <p class="fg-passcard__state">
        <Icon name="check" size={16} />
        {t('fg.groups.active')}
      </p>
    </figure>
  );
}
