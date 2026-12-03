import { useEffect, useRef, useState } from 'preact/hooks';
import { prefersReducedMotion } from './motion';

/**
 * Smooth ease-out numeric roll-up (React Bits `CountUp` pattern ported to zero-dep Preact).
 * Renders the exact target value immediately during SSR and when reduced motion is enabled.
 */
export function CountUp({
  value,
  decimals = 0,
  durationMs = 550,
  prefix = '',
  suffix = '',
  className,
}: {
  readonly value: number;
  readonly decimals?: number;
  readonly durationMs?: number;
  readonly prefix?: string;
  readonly suffix?: string;
  readonly className?: string;
}) {
  const [shown, setShown] = useState(value);
  const fromRef = useRef<number | null>(null);

  useEffect(() => {
    const startValue = fromRef.current ?? 0;
    fromRef.current = value;
    if (
      prefersReducedMotion() ||
      typeof requestAnimationFrame !== 'function' ||
      startValue === value
    ) {
      setShown(value);
      return undefined;
    }
    const start = performance.now();
    let frame = 0;
    const step = (now: number): void => {
      const progress = Math.min(1, (now - start) / durationMs);
      // Ease-out cubic: brisk lift, gentle settle.
      const eased = 1 - (1 - progress) ** 3;
      const next = startValue + (value - startValue) * eased;
      setShown(progress >= 1 ? value : next);
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [value, durationMs]);

  const formatted = decimals > 0 ? shown.toFixed(decimals) : String(Math.round(shown));
  return (
    <span class={className}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}
