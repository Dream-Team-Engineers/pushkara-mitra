import { execSync } from 'node:child_process';
import { resolve } from 'node:path';
import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';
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

/** Short commit of the source being built, shown in the app so a stale copy is easy to spot. */
function buildId(): string {
  try {
    return execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

export default defineConfig(({ mode }) => {
  const staging = mode === 'staging';
  // Live release: sign-in, partners (with phone notifications) and groups are compiled in.
  const release = mode === 'release';
  return {
    root: 'web',
    define: {
      'import.meta.env.VITE_BUILD_ID': JSON.stringify(
        `${buildId()}${mode === 'staging' ? ' staging' : ''}`,
      ),
      'import.meta.env.VITE_GOOGLE_CLIENT_ID': JSON.stringify(
        staging || release ? GOOGLE_CLIENT_ID_PUBLIC : '',
      ),
      // Device position on the map: staging build only (flags.ts, OQ-041).
      'import.meta.env.VITE_DEVICE_LOCATION': JSON.stringify(staging ? 'enabled' : ''),
      // Real groups (create, join, members): staging and release builds (flags.ts, ADR 0017).
      // Live position sharing is a separate flag and stays staging only.
      'import.meta.env.VITE_GROUPS': JSON.stringify(staging || release ? 'enabled' : ''),
      // Partners (priests and volunteers): staging and release builds (flags.ts, ADR 0019, ADR 0020).
      'import.meta.env.VITE_PARTNERS': JSON.stringify(staging || release ? 'enabled' : ''),
      // App-open and install counters for the staff dashboard: staging build only (ADR 0018).
      'import.meta.env.VITE_METRICS': JSON.stringify(mode === 'staging' ? 'enabled' : ''),
      // New Travel guide screen: staging and release builds (owner approved for production
      // 2026-12-04). ROLLBACK to the previous Travel screen: change `staging || release` below to
      // `false`, rebuild and redeploy.
      'import.meta.env.VITE_TRAVEL_GUIDE': JSON.stringify(staging || release ? 'enabled' : ''),
      // Live Conditions screen (wave strips, gauges, alert banner): staging only. Production keeps
      // the previous screen (owner decision 2026-12-04).
      'import.meta.env.VITE_CONDITIONS_LIVE': JSON.stringify(staging ? 'enabled' : ''),
      // Labelled sample rows and the sample sponsored strip: every build except production (OQ-044).
      'import.meta.env.VITE_SHOW_SAMPLES': JSON.stringify(
        mode === 'production' || release ? '' : 'enabled',
      ),
    },
    plugins: [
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
