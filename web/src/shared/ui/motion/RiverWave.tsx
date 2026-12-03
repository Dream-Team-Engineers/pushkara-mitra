/**
 * Compact decorative river-level wave strip for the Conditions screen.
 * Mirrors the three-level scale (`low` = Normal, `moderate` = Rising, `high` = High) plus `noData`
 * (calm baseline) alongside the text meter so colour and motion are never the sole signal.
 */
export type RiverLevel = 'low' | 'moderate' | 'high' | 'noData';

const WAVE_PATH: Readonly<Record<RiverLevel, string>> = {
  noData: 'M0 15h96',
  low: 'M0 15q12-3 24 0t24 0 24 0 24 0v9H0z',
  moderate: 'M0 11q12-4 24 0t24 0 24 0 24 0v13H0z',
  high: 'M0 7q12-4.5 24 0t24 0 24 0 24 0v17H0z',
};

export function RiverWave({ level }: { readonly level: RiverLevel }) {
  return (
    <svg
      class={`rwave rwave--${level}`}
      viewBox="0 0 48 24"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path class="rwave__crest" d={WAVE_PATH[level]} />
    </svg>
  );
}
