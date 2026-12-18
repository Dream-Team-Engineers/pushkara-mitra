import { cloudflareTest } from '@cloudflare/vitest-plugin';
import preact from '@preact/preset-vite';
import { defineConfig } from 'vitest/config';

// Worker and frontend code both count (gap review 11 Dec 2026). Floors sit a little under the
// measured figures so a change that drops tests fails `npm run test:coverage`; raise them as tests grow.
const coverage = {
  provider: 'istanbul' as const,
  reporter: ['text-summary', 'lcov'],
  include: ['src/**/*.ts', 'web/src/**/*.{ts,tsx}'],
  exclude: ['**/*.test.{ts,tsx}', '**/*.d.ts', 'web/src/shared/testing/**'],
  // Measured 11 Dec 2026: statements 65.9%, branches 60.3%, functions 56.7%, lines 67.9%.
  thresholds: { statements: 63, branches: 57, functions: 54, lines: 65 },
};

export default defineConfig({
  test: {
    coverage,
    projects: [
      {
        // Worker code runs inside workerd via the Cloudflare pool.
        plugins: [
          cloudflareTest({
            wrangler: { configPath: './wrangler.toml' },
            miniflare: { d1Databases: ['DB'] },
          }),
        ],
        test: {
          name: 'worker',
          include: ['tests/worker/**/*.test.ts'],
        },
      },
      {
        // Frontend logic and server-rendered component tests run on Node (no DOM library).
        plugins: [preact()],
        // Tests render the labelled sample rows; only the production build hides them (OQ-044).
        define: {
          'import.meta.env.VITE_SHOW_SAMPLES': JSON.stringify('enabled'),
          'import.meta.env.VITE_UPDATES': JSON.stringify('enabled'),
          'import.meta.env.VITE_CHAT_ROOMS': JSON.stringify('enabled'),
        },
        test: {
          name: 'web',
          environment: 'node',
          include: ['web/src/**/*.test.{ts,tsx}'],
          setupFiles: ['web/src/shared/testing/setup.ts'],
        },
      },
      {
        // Static guards and repo scripts need the filesystem, so they run on Node.
        test: {
          name: 'repo-guards',
          environment: 'node',
          include: ['tests/guards/**/*.test.ts'],
          // Several guards spawn shell scripts; on Windows with many workers the 5s default flakes.
          testTimeout: 30_000,
        },
      },
    ],
  },
});
