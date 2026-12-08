import type { WeatherCondition } from '../../data/weather';

/**
 * Lightweight animated SVG glyph for MET Norway weather conditions. Decorative (the condition word
 * is always rendered alongside in text), so hidden from assistive technology. CSS pauses its subtle
 * motion in reduced-motion and high-contrast outdoor modes.
 */
export function WeatherGlyph({
  condition,
  size = 34,
}: {
  readonly condition: WeatherCondition | null;
  readonly size?: number;
}) {
  const kind = condition ?? 'partly';
  return (
    <svg
      class={`wglyph wglyph--${kind}`}
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {kind === 'clear' ? (
        <g class="wglyph__sun">
          <circle cx="16" cy="16" r="5.5" class="icon__fill" />
          <path d="M16 4v3M16 25v3M4 16h3M25 16h3M7.5 7.5l2.2 2.2M22.3 22.3l2.2 2.2M24.5 7.5l-2.2 2.2M9.7 22.3l-2.2 2.2" />
        </g>
      ) : null}
      {kind === 'partly' ? (
        <>
          <g class="wglyph__sun">
            <circle cx="12" cy="12" r="4" class="icon__fill" />
            <path d="M12 4.5v2M5.5 12h2M7.2 7.2l1.4 1.4M16.8 7.2l-1.4 1.4" />
          </g>
          <path
            class="wglyph__cloud"
            d="M11 23a3.5 3.5 0 0 1-.4-7A5 5 0 0 1 20.5 14.5a3.5 3.5 0 0 1 .5 7z"
          />
        </>
      ) : null}
      {kind === 'cloudy' ? (
        <path class="wglyph__cloud" d="M9 22a4 4 0 0 1-.5-8A6 6 0 0 1 20 12a4.5 4.5 0 0 1 1 9z" />
      ) : null}
      {kind === 'rain' ? (
        <>
          <path
            class="wglyph__cloud"
            d="M9 19a3.5 3.5 0 0 1-.4-7A5.5 5.5 0 0 1 19.5 10.5 4 4 0 0 1 20.5 19z"
          />
          <path class="wglyph__drop" d="M11 22l-1.2 3.5M16 22l-1.2 3.5M21 22l-1.2 3.5" />
        </>
      ) : null}
      {kind === 'thunder' ? (
        <>
          <path
            class="wglyph__cloud"
            d="M9 18a3.5 3.5 0 0 1-.4-7A5.5 5.5 0 0 1 19.5 9.5 4 4 0 0 1 20.5 18z"
          />
          <path class="wglyph__bolt" d="M16.5 18.5L13 24h3.5l-1 4.5L20 22h-3.5z" />
        </>
      ) : null}
      {kind === 'fog' ? (
        <g class="wglyph__cloud">
          <path d="M6 12h20M4 17h24M8 22h16" />
        </g>
      ) : null}
    </svg>
  );
}
