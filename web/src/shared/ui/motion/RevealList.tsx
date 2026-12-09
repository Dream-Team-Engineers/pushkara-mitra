import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { animateEl, prefersReducedMotion } from './motion';

const STAGGER_MS = 45;
const MAX_STAGGER_ITEMS = 8;

/**
 * Staggered scroll-reveal list (React Bits `AnimatedList` pattern ported to zero-dep Preact).
 * Uses IntersectionObserver + WAAPI so items animate once on entry with zero CSS overhead or
 * inline styles. Falls back immediately in SSR, older WebViews, or reduced-motion mode.
 */
export function RevealList({
  class: className = 'card-list',
  children,
}: {
  readonly class?: string;
  readonly children: ComponentChildren;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  // Items that already played their entrance. Kept across renders: the shared 1-second clock
  // re-renders these lists, and replaying the reveal each time made the cards blink.
  const revealed = useRef(new WeakSet<Element>());

  useEffect(() => {
    const list = listRef.current;
    if (list === null || prefersReducedMotion()) return undefined;
    const items = [...list.children].filter((item) => !revealed.current.has(item));
    if (items.length === 0) return undefined;

    if (typeof IntersectionObserver !== 'function') {
      items.slice(0, MAX_STAGGER_ITEMS).forEach((item, index) => {
        revealed.current.add(item);
        animateEl(
          item,
          [
            { opacity: 0, transform: 'translate3d(0, 14px, 0)' },
            { opacity: 1, transform: 'translate3d(0, 0, 0)' },
          ],
          {
            duration: 380,
            delay: index * STAGGER_MS,
            easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
            fill: 'backwards',
          },
        );
      });
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        let batchIndex = 0;
        for (const entry of entries) {
          if (!entry.isIntersecting || revealed.current.has(entry.target)) continue;
          revealed.current.add(entry.target);
          observer.unobserve(entry.target);
          animateEl(
            entry.target,
            [
              { opacity: 0, transform: 'translate3d(0, 14px, 0)' },
              { opacity: 1, transform: 'translate3d(0, 0, 0)' },
            ],
            {
              duration: 380,
              delay: Math.min(batchIndex, MAX_STAGGER_ITEMS) * STAGGER_MS,
              easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
              fill: 'backwards',
            },
          );
          batchIndex += 1;
        }
      },
      { rootMargin: '0px 0px -24px 0px', threshold: 0.05 },
    );

    for (const item of items) observer.observe(item);
    return () => {
      observer.disconnect();
    };
  }, [children]);

  return (
    <ul ref={listRef} class={className}>
      {children}
    </ul>
  );
}
