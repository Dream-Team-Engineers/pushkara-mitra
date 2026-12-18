import { execSync } from 'node:child_process';
import { resolve } from 'node:path';
import preact from '@preact/preset-vite';
import { defineConfig, type Plugin } from 'vite';
import { pruneMaplibreCssPlugin } from './web/build/pruneMapCss';
import { serviceWorkerPlugin } from './web/build/sw';

/**
 * Frontend build (ADR 0011). Source lives in web/, output goes to dist/web.
 * The public shell in public/ keeps serving until the cut-over PR changes wrangler.toml.
 * CSP is `script-src 'self'; style-src 'self'`, so nothing may be inlined into the HTML.
 */
/**
 * Public Google OAuth client ID (not a secret). It is compiled into two builds only: staging
 * (`vite build --mode staging`) and the live release (`vite build --mode release`, owner decision
 * 2026-11-28: sign-in and partners on for production). A plain `vite build` (CI, preview, tests)
 * gets no ID, so sign-in stays off there. Keep it equal to GOOGLE_CLIENT_ID in wrangler.toml
 * [env.staging.vars] and [env.production.vars] (tests/guards/google-signin-config.test.ts checks this).
 */
const GOOGLE_CLIENT_ID_PUBLIC =
  '433695131529-igclhmojpijekd1nq65m2jnue5rno8tr.apps.googleusercontent.com';

/**
 * What the app shows as "Build ...": short commit, the build time in India time (12-hour clock) and a
 * number: the pull request number when the commit message has one ("(#123)"), otherwise the commit
 * count (there are no pull requests since the owner's 2026-11-14 direction).
 */
function buildId(): string {
  const git = (args: string): string => execSync(`git ${args}`, { encoding: 'utf8' }).trim();
  try {
    const sha = git('rev-parse --short HEAD');
    const pr = /\(#(\d+)\)/.exec(git('log -1 --format=%s'))?.[1];
    const number = pr ?? git('rev-list --count HEAD');
    const when = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
      .format(new Date())
      .replace(/\s*(am|pm)$/i, (_all, meridiem: string) => ` ${meridiem.toUpperCase()}`);
    return `${sha} · ${when} IST · #${number}`;
  } catch {
    return 'unknown';
  }
}

/**
 * Worker origin the Android app talks to (ADR 0024). Staging Worker for tester builds; override with
 * NATIVE_API_BASE only for another Worker owned by the project. https, host only, no path or port.
 */
const NATIVE_API_BASE_DEFAULT = 'https://pushkara-mitra-staging.dreamteamtech.workers.dev';

export function nativeApiBase(value: string | undefined): string {
  const base = value && value !== '' ? value : NATIVE_API_BASE_DEFAULT;
  const url = new URL(base);
  if (url.protocol !== 'https:' || url.origin !== base || url.username !== '' || url.port !== '') {
    throw new Error(`NATIVE_API_BASE must be an https origin without path or port: ${base}`);
  }
  return base;
}

/** The app page has no response headers, so its CSP is a meta tag (same rules as the web build, plus the API origin). */
export function nativeCsp(apiBase: string): string {
  return [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self' ${apiBase}`,
    "worker-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
}

function nativeCspPlugin(apiBase: string): Plugin {
  return {
    name: 'native-csp',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: nativeCsp(apiBase) },
        injectTo: 'head-prepend',
      },
    ],
  };
}

export default defineConfig(({ mode }) => {
  const staging = mode === 'staging';
  // Android app build: same feature set as the live release, API on the Worker origin below.
  const native = mode === 'native';
  // Live release: sign-in, partners (with phone notifications) and groups are compiled in.
  const release = mode === 'release' || native;
  return {
    root: 'web',
    define: {
      'import.meta.env.VITE_BUILD_ID': JSON.stringify(
        `${buildId()}${mode === 'staging' ? ' · staging' : ''}`,
      ),
      'import.meta.env.VITE_GOOGLE_CLIENT_ID': JSON.stringify(
        // The Android app has no web sign-in: Google refuses OAuth inside a web view (OQ-086).
        native ? '' : staging || release ? GOOGLE_CLIENT_ID_PUBLIC : '',
      ),
      'import.meta.env.VITE_NATIVE': JSON.stringify(native ? 'enabled' : ''),
      'import.meta.env.VITE_API_BASE': JSON.stringify(
        native ? nativeApiBase(process.env['NATIVE_API_BASE']) : '',
      ),
      // Device position on the map: staging build only (flags.ts, OQ-041).
      'import.meta.env.VITE_DEVICE_LOCATION': JSON.stringify(staging ? 'enabled' : ''),
      // Real groups (create, join, members): staging and release builds (flags.ts, ADR 0017).
      // Live position sharing is a separate flag and stays staging only.
      'import.meta.env.VITE_GROUPS': JSON.stringify(staging || release ? 'enabled' : ''),
      // Ready-made group messages: staging build only (ADR 0023).
      'import.meta.env.VITE_GROUP_MESSAGES': JSON.stringify(staging ? 'enabled' : ''),
      'import.meta.env.VITE_CHAT_ROOMS': JSON.stringify(staging ? 'enabled' : ''),
      // Partners (priests and volunteers): staging and release builds (flags.ts, ADR 0019, ADR 0020).
      'import.meta.env.VITE_PARTNERS': JSON.stringify(staging || release ? 'enabled' : ''),
      // App-open and install counters for the staff dashboard: staging build only (ADR 0018).
      'import.meta.env.VITE_METRICS': JSON.stringify(mode === 'staging' ? 'enabled' : ''),
      // Travel: off, so every build shows the screen drawn by the owner (2026-12-08). ROLLBACK to
      // the Transport Guide: change '' below to 'enabled', rebuild and redeploy.
      'import.meta.env.VITE_TRAVEL_GUIDE': JSON.stringify(''),
      // Live Conditions screen (gauges, alert banner): staging only. Production keeps
      // the previous screen (owner decision 2026-12-04).
      'import.meta.env.VITE_CONDITIONS_LIVE': JSON.stringify(staging ? 'enabled' : ''),
      // Updates tab: staging only (owner decision 2026-12-14, N3).
      'import.meta.env.VITE_UPDATES': JSON.stringify(staging ? 'enabled' : ''),
      // Labelled sample rows and the sample sponsored strip: every build except production (OQ-044).
      'import.meta.env.VITE_SHOW_SAMPLES': JSON.stringify(
        mode === 'production' || release ? '' : 'enabled',
      ),
    },
    plugins: [
      ...(native ? [nativeCspPlugin(nativeApiBase(process.env['NATIVE_API_BASE']))] : []),
      // Drops MapLibre styles for controls the Map screen never creates (CSS budget, N10).
      pruneMaplibreCssPlugin(),
      preact(),
      serviceWorkerPlugin(resolve(import.meta.dirname, 'web/build/sw.template.js')),
    ],
    build: {
      outDir: '../dist/web',
      emptyOutDir: true,
      target: 'es2022',
      sourcemap: false,
      cssCodeSplit: true,
      assetsInlineLimit: 0,
      modulePreload: { polyfill: false },
    },
  };
});
