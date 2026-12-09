// Measures the built frontend (dist/web) against the agreed budgets and fails when one is exceeded.
// Budgets come from docs/frontend/budgets-and-licences.md (stricter value wins, ADR 0011).
// Sizes are gzip -9 of text assets and raw bytes of already-compressed assets (fonts, images).
// This is a lab measurement of build output, not a field or device measurement.
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

const KB = 1024;
const DIST = process.argv[2] ?? 'dist/web';

const BUDGETS = {
  initialJs: 100 * KB,
  routeChunk: 50 * KB,
  // Owner-accepted exception (2026-11-19, ADR 0016): MapLibre loads only on the Map screen, and only
  // when the regional archive exists. It has its own cap so it cannot grow unnoticed.
  mapChunk: 350 * KB,
  // Owner-raised (2026-12-09): the redesigned screens ship more CSS (34 KB gzip measured).
  css: 40 * KB,
  initialJsAndCss: 125 * KB,
  // Owner-raised (2026-12-09): Telugu fonts for the default language measure 208 KB gzip.
  fonts: 250 * KB,
  firstVisit: 300 * KB,
};

if (!existsSync(join(DIST, 'index.html'))) {
  console.error(`No build output at ${DIST}. Run "npm run build:web" first.`);
  process.exit(2);
}

function listFiles(dir) {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
}

const files = listFiles(DIST).map((path) => {
  const bytes = readFileSync(path);
  const ext = extname(path);
  const text = ['.js', '.css', '.html', '.json', '.svg', '.webmanifest', '.mjs'].includes(ext);
  return {
    // Forward slashes on every platform: the paths in index.html use them, and on Windows the
    // backslash keys made every lookup miss (initial JS and CSS measured as 0 KB).
    path: path
      .slice(DIST.length + 1)
      .split(sep)
      .join('/'),
    ext,
    size: text ? gzipSync(bytes, { level: 9 }).length : bytes.length,
    raw: bytes.length,
  };
});

const byPath = new Map(files.map((file) => [file.path, file]));
const html = readFileSync(join(DIST, 'index.html'), 'utf8');

function referenced(pattern) {
  return [...html.matchAll(pattern)].map((match) => match[1].replace(/^\//, ''));
}

const initialJsPaths = new Set([
  ...referenced(/<script\b[^>]*\bsrc="([^"]+)"/g),
  ...[...html.matchAll(/<link\b[^>]*>/g)]
    .map((match) => match[0])
    .filter((tag) => /rel="modulepreload"/.test(tag))
    .map((tag) => /href="([^"]+)"/.exec(tag)?.[1])
    .filter(Boolean)
    .map((href) => href.replace(/^\//, '')),
]);
const initialCssPaths = new Set(
  [...html.matchAll(/<link\b[^>]*>/g)]
    .map((match) => match[0])
    .filter((tag) => /rel="stylesheet"/.test(tag))
    .map((tag) => /href="([^"]+)"/.exec(tag)?.[1])
    .filter(Boolean)
    .map((href) => href.replace(/^\//, '')),
);

const sum = (items) => items.reduce((total, item) => total + item.size, 0);
const pick = (paths) => [...paths].map((path) => byPath.get(path)).filter(Boolean);

const initialJs = pick(initialJsPaths);
const initialCss = pick(initialCssPaths);
// Every file index.html references must be found in the build; otherwise the measurement is wrong.
const missing = [...initialJsPaths, ...initialCssPaths].filter((path) => !byPath.has(path));
if (initialJs.length === 0 || missing.length > 0) {
  console.error(
    `Bundle measurement is not trustworthy: index.html references ${[...initialJsPaths, ...initialCssPaths].length} initial file(s), missing from the build: ${missing.join(', ') || 'all of the JavaScript'}.`,
  );
  process.exit(2);
}
const allCss = files.filter((file) => file.ext === '.css');
const isMapChunk = (file) => /^assets\/LiveMap-/.test(file.path);
const routeChunks = files.filter(
  (file) =>
    file.ext === '.js' &&
    file.path !== 'sw.js' &&
    !initialJsPaths.has(file.path) &&
    !isMapChunk(file),
);
const mapChunks = files.filter((file) => file.ext === '.js' && isMapChunk(file));
const allFonts = files.filter((file) => ['.woff2', '.woff', '.ttf', '.otf'].includes(file.ext));
// Hindi fonts download only when Hindi text is shown (unicode-range), so they are reported apart.
const onDemandFonts = allFonts.filter((file) => /Devanagari/.test(file.path));
const fonts = allFonts.filter((file) => !onDemandFonts.includes(file));
const htmlFile = byPath.get('index.html');

const results = [
  ['Initial JavaScript (gzip)', sum(initialJs), BUDGETS.initialJs],
  [
    'Largest route chunk (gzip)',
    Math.max(0, ...routeChunks.map((file) => file.size)),
    BUDGETS.routeChunk,
  ],
  [
    'Map chunk (gzip, Map screen only)',
    Math.max(0, ...mapChunks.map((file) => file.size)),
    BUDGETS.mapChunk,
  ],
  ['All CSS (gzip)', sum(allCss), BUDGETS.css],
  ['Initial JavaScript + CSS (gzip)', sum(initialJs) + sum(initialCss), BUDGETS.initialJsAndCss],
  ['Fonts for the default language (Latin + Telugu)', sum(fonts), BUDGETS.fonts],
  [
    'First visit estimate (HTML + initial JS + CSS + fonts)',
    (htmlFile?.size ?? 0) + sum(initialJs) + sum(initialCss) + sum(fonts),
    BUDGETS.firstVisit,
  ],
];

const kb = (bytes) => `${(bytes / KB).toFixed(1)} KB`;
const lines = [
  '### Frontend bundle budget (dist/web, lab measurement)',
  '',
  '| Metric | Measured | Budget | Result |',
  '| --- | --- | --- | --- |',
  ...results.map(
    ([name, size, budget]) =>
      `| ${name} | ${kb(size)} | ${kb(budget)} | ${size <= budget ? 'within' : 'OVER'} |`,
  ),
  '',
  `Initial JS files: ${[...initialJsPaths].join(', ') || 'none'}`,
  `On-demand Hindi fonts (not in the first visit): ${kb(sum(onDemandFonts))}`,
  `Route chunks: ${routeChunks.length} (${routeChunks.map((file) => `${file.path} ${kb(file.size)}`).join(', ') || 'none'})`,
];
console.log(lines.join('\n'));

if (process.env.GITHUB_STEP_SUMMARY)
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`);
writeFileSync(
  join(DIST, '..', 'web-budget.json'),
  JSON.stringify(
    { budgets: BUDGETS, results: results.map(([name, size, budget]) => ({ name, size, budget })) },
    null,
    2,
  ),
);

if (results.some(([, size, budget]) => size > budget)) {
  console.error('Bundle budget exceeded.');
  process.exit(1);
}
