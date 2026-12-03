import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { animateEl, prefersReducedMotion } from './motion';

/**
 * Zero-dependency FLIP list (GSAP Flip equivalent) for smoothly gliding items into their new slot
 * when the order changes (for example, when a pilgrim stars a ghat to pin it to the top).
 *
 * Each direct child `<li>` should carry `data-flip-id="<stable-id>"`. Uses WAAPI transform-only
 * transitions so there are no inline styles and zero layout thrashing during animation.
 */
export function FlipList({
  orderKey,
  class: className = 'card-list',
  children,
}: {
  /** Changes whenever the rendered order of items changes. */
  readonly orderKey: string;
  readonly class?: string;
  readonly children: ComponentChildren;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  const positions = useRef<Map<string, DOMRect>>(new Map());

  useLayoutEffect(() => {
    const list = listRef.current;
    if (list === null) return;
    const prev = positions.current;
    const next = new Map<string, DOMRect>();
    const animate = !prefersReducedMotion() && prev.size > 0;

    for (const child of list.children) {
      const id = child.getAttribute('data-flip-id');
      if (id === null) continue;
      const rect = child.getBoundingClientRect();
      next.set(id, rect);
      if (!animate) continue;
      const before = prev.get(id);
      if (before === undefined) continue;
      const dx = before.left - rect.left;
      const dy = before.top - rect.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      animateEl(
        child,
        [
          { transform: `translate3d(${String(dx)}px, ${String(dy)}px, 0)` },
          { transform: 'translate3d(0, 0, 0)' },
        ],
        { duration: 360, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
    }

    positions.current = next;
  }, [orderKey]);

  return (
    <ul ref={listRef} class={className}>
      {children}
    </ul>
  );
}
