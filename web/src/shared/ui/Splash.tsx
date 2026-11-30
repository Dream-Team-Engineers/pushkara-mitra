import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { locale, t, type MessageKey } from '../i18n/i18n';
import { Bi } from './Bi';

const SHOW_MS = 3000;
const SHOW_MS_REDUCED = 500;
const FADE_MS = 400;

const TILES: readonly { readonly key: MessageKey; readonly icon: ComponentChildren }[] = [
  {
    key: 'module.group.title',
    icon: (
      <>
        <circle cx="10" cy="13" r="6" fill="#2f9e57" />
        <path d="M1 33c0-8 4-12 9-12s9 4 9 12z" fill="#2f9e57" />
        <circle cx="38" cy="13" r="6" fill="#1b6fb8" />
        <path d="M29 33c0-8 4-12 9-12s9 4 9 12z" fill="#1b6fb8" />
        <circle cx="24" cy="10" r="8" fill="#12808f" stroke="#fff7ea" stroke-width="2" />
        <path d="M11 38c0-12 6-18 13-18s13 6 13 18z" fill="#12808f" stroke="#fff7ea" />
      </>
    ),
  },
  {
    key: 'module.map.title',
    icon: (
      <>
        <path d="M3 21l13-5 16 5 13-5v18l-13 5-16-5-13 5z" fill="#1b8ec2" />
        <path d="M16 16v18l16 5V21z" fill="#6cc3df" />
        <path
          d="M24 1c-6 0-10 4-10 10 0 7 10 17 10 17s10-10 10-17c0-6-4-10-10-10z"
          fill="#e0452c"
        />
        <circle cx="24" cy="11" r="4" fill="#fff" />
      </>
    ),
  },
  {
    key: 'module.updates.title',
    icon: (
      <>
        <rect x="7" y="6" width="34" height="32" rx="4" fill="#fff" stroke="#1b6fb8" />
        <path d="M7 10a4 4 0 0 1 4-4h26a4 4 0 0 1 4 4v7H7z" fill="#1b6fb8" />
        <path d="M15 2v8M33 2v8" stroke="#0d2f5c" stroke-width="4" stroke-linecap="round" />
        <path
          d="M13 22h5v5h-5zM22 22h5v5h-5zM30 22h5v5h-5zM13 30h5v4h-5zM22 30h5v4h-5z"
          fill="#1b6fb8"
        />
      </>
    ),
  },
  {
    key: 'module.ghats.title',
    icon: (
      <>
        <path d="M24 1v10" stroke="#8a4a0f" stroke-width="2" />
        <path d="M25 1h10l-3 3 3 3H25z" fill="#e0452c" />
        <path d="M24 9c-7 4-10 11-11 21h22c-1-10-4-17-11-21z" fill="#ee8420" />
        <path d="M4 30h40v4H4zM7 35h34v4H7z" fill="#d96a12" />
        <path d="M20 30v-6a4 4 0 0 1 8 0v6z" fill="#fff7ea" />
      </>
    ),
  },
  {
    key: 'module.stay.title',
    icon: (
      <>
        <path d="M5 17L24 3l19 14" fill="none" stroke="#ee8420" stroke-width="4" />
        <path d="M9 19v20M9 32h31v7" fill="none" stroke="#1b5fa8" stroke-width="3" />
        <circle cx="16" cy="25" r="4" fill="#1b5fa8" />
        <path d="M21 22h13a6 6 0 0 1 6 6v2H21z" fill="#1b5fa8" />
      </>
    ),
  },
  {
    key: 'module.help.title',
    icon: (
      <>
        <path d="M13 31V20a11 11 0 0 1 22 0v11z" fill="#d62d20" />
        <rect x="9" y="31" width="30" height="7" rx="2" fill="#0d2f5c" />
        <path d="M24 16l2 6 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#ffd75e" />
        <path d="M24 1v5M8 7l4 4M40 7l-4 4M2 21h6M40 21h6" stroke="#d62d20" stroke-width="3" />
      </>
    ),
  },
];

const BIRDS = [1, 2, 3] as const;

function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Branded splash, shown once at each launch over the app while it settles; nothing is stored. It is decorative:
 * the app underneath is already rendered and readable, so it is hidden from assistive technology
 * and any tap or key press skips it. It carries no data and makes no request beyond its two pictures. The tiles are
 * pictures, not links, and name only screens the app has.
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
    <div class={leaving ? 'splash splash--leaving' : 'splash'} aria-hidden="true">
      <div class="splash__stage">
        <img class="splash__bg" src="/splash/bridge-v1.webp" alt="" decoding="async" />
        <span class="splash__sun" />
        {BIRDS.map((n) => (
          <svg key={n} class={`splash__bird splash__bird--${String(n)}`} viewBox="0 0 22 10">
            <path d="M1 7Q6 0 11 6Q16 0 21 7" />
          </svg>
        ))}
        <span class="splash__ripple" />
        <span class="splash__ripple splash__ripple--2" />
        <span class="splash__ripple splash__ripple--3" />
        <div class="splash__top">
          <img
            class="splash__logo"
            src="/splash/logo-v1.webp"
            width={544}
            height={615}
            alt=""
            decoding="async"
          />
        </div>
        <p class="splash__tag">
          {/* The logo already spells the name in English; other languages add their own. */}
          {locale.value === 'en' ? null : <strong class="splash__name">{t('app.name')}</strong>}
          <Bi k="app.tagline" />
        </p>
        <ul class="splash__tiles">
          {TILES.map((tile) => (
            <li key={tile.key} class="splash__tile">
              <svg viewBox="0 0 48 40">{tile.icon}</svg>
              <span>
                <Bi k={tile.key} stacked />
              </span>
            </li>
          ))}
        </ul>
        <div class="splash__foot">
          <p class="splash__event">
            <Bi k="splash.event" />
          </p>
          <p class="splash__fine">
            <Bi k="app.disclaimer" />
          </p>
        </div>
      </div>
    </div>
  );
}
