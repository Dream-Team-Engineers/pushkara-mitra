import { useEffect, useState } from 'preact/hooks';

const SHOW_MS = 3000;
const SHOW_MS_REDUCED = 500;
const FADE_MS = 400;

function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * The design's splash picture, shown once at each launch over the app while it settles; nothing is
 * stored. It is decorative: the app underneath is already rendered and readable, so it is hidden
 * from assistive technology and any tap or key press skips it.
 */
export function Splash() {
  const [visible, setVisible] = useState(true);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!visible) return undefined;
    const wait = prefersReducedMotion() ? SHOW_MS_REDUCED : SHOW_MS;
    const leave = setTimeout(() => {
      setLeaving(true);
    }, wait);
    const done = setTimeout(() => {
      setVisible(false);
    }, wait + FADE_MS);
    const skip = (): void => {
      setLeaving(true);
      setTimeout(() => {
        setVisible(false);
      }, FADE_MS);
    };
    window.addEventListener('keydown', skip, { once: true });
    window.addEventListener('pointerdown', skip, { once: true });
    return () => {
      clearTimeout(leave);
      clearTimeout(done);
      window.removeEventListener('keydown', skip);
      window.removeEventListener('pointerdown', skip);
    };
  }, [visible]);

  if (!visible) return null;
  return (
    <div
      class={leaving ? 'splash fg-splash splash--leaving' : 'splash fg-splash'}
      aria-hidden="true"
    >
      <img src="/design/splash.webp" alt="" aria-hidden="true" decoding="async" />
    </div>
  );
}
