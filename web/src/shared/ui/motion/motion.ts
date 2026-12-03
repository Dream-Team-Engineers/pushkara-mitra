/**
 * Zero-dependency motion helpers built on the Web Animations API (Element.animate).
 *
 * Why WAAPI instead of inline styles or third-party animation engines:
 * - Passes the strict CSP (`style-src 'self'`, no inline `style="..."` attributes).
 * - Zero extra runtime dependencies (passes `licence-check` and stays well inside the 100 KB JS cap).
 * - Runs transform/opacity on the compositor thread for smooth 60 fps on low-end Android phones.
 * - No-ops cleanly during SSR and whenever the user prefers reduced motion.
 */
export function prefersReducedMotion(): boolean {
  return (
    typeof window === 'undefined' ||
    (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)
  );
}

/** Runs a WAAPI animation only in browsers that support it and when motion is allowed. */
export function animateEl(
  element: Element | null | undefined,
  keyframes: Keyframe[] | PropertyIndexedKeyframes,
  options: KeyframeAnimationOptions,
): Animation | null {
  if (
    element === null ||
    element === undefined ||
    prefersReducedMotion() ||
    typeof element.animate !== 'function'
  ) {
    return null;
  }
  return element.animate(keyframes, options);
}
