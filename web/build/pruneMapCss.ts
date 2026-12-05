import type { Plugin } from 'vite';

/**
 * Trims MapLibre's own stylesheet to what the Map screen uses (CSS budget, PROJECT_STATUS N10).
 * The package ships styles for every control it can draw; the logo alone is about 39 KB of inline
 * pictures repeated in the forced-colours variants. The Map screen creates only: the map and its
 * canvas, markers (ghat pins, the device dot, group members), the zoom buttons, the scale bar, the
 * compact attribution and the two-finger gesture hint. Rules for every other control are dropped.
 *
 * `tests/guards/map-css-usage.test.ts` fails if LiveMap starts using a control whose styles are
 * dropped here, so a new control cannot silently lose its look.
 */
export const DROPPED_MAP_CONTROLS = [
  'maplibregl-ctrl-logo',
  'maplibregl-popup',
  'maplibregl-user-location',
  'maplibregl-ctrl-geolocate',
  'maplibregl-ctrl-fullscreen',
  'maplibregl-ctrl-shrink',
  'maplibregl-ctrl-terrain',
  'maplibregl-ctrl-globe',
  'maplibregl-ctrl-compass',
] as const;

/** Each name matches as a prefix: `maplibregl-popup` also covers `maplibregl-popup-tip`. */
const DROPPED = new RegExp(`(?<![\\w-])(?:${DROPPED_MAP_CONTROLS.join('|')})`);

interface Chunk {
  readonly head: string;
  /** Text between the braces; null for a statement such as `@charset "x";`. */
  readonly body: string | null;
}

/** Splits CSS into top-level chunks, aware of strings, comments and nested braces. */
function chunks(css: string): Chunk[] {
  const out: Chunk[] = [];
  let i = 0;
  while (i < css.length) {
    let body: string | null;
    // Read the head up to `{` or `;`, skipping strings and comments.
    let j = i;
    let end = false;
    while (j < css.length && !end) {
      const c = css[j] ?? '';
      if (c === '"' || c === "'") {
        const quote = c;
        j++;
        while (j < css.length && css[j] !== quote) j += css[j] === '\\' ? 2 : 1;
        j++;
      } else if (c === '/' && css[j + 1] === '*') {
        const close = css.indexOf('*/', j + 2);
        j = close < 0 ? css.length : close + 2;
      } else if (c === '(') {
        // url(data:...) and :is(...) may hold quotes or `;`
        let depth = 1;
        j++;
        while (j < css.length && depth > 0) {
          const d = css[j] ?? '';
          if (d === '"' || d === "'") {
            j++;
            while (j < css.length && css[j] !== d) j += css[j] === '\\' ? 2 : 1;
          } else if (d === '(') depth++;
          else if (d === ')') depth--;
          j++;
        }
      } else if (c === '{' || c === ';') {
        end = true;
      } else j++;
    }
    const head = css.slice(i, j);
    if (css[j] === '{') {
      let depth = 1;
      let k = j + 1;
      while (k < css.length && depth > 0) {
        const c = css[k] ?? '';
        if (c === '"' || c === "'") {
          k++;
          while (k < css.length && css[k] !== c) k += css[k] === '\\' ? 2 : 1;
        } else if (c === '(') {
          let paren = 1;
          k++;
          while (k < css.length && paren > 0) {
            const d = css[k] ?? '';
            if (d === '"' || d === "'") {
              k++;
              while (k < css.length && css[k] !== d) k += css[k] === '\\' ? 2 : 1;
            } else if (d === '(') paren++;
            else if (d === ')') paren--;
            k++;
          }
          continue;
        } else if (c === '{') depth++;
        else if (c === '}') depth--;
        k++;
      }
      body = css.slice(j + 1, k - 1);
      i = k;
    } else {
      i = j + 1;
      body = null;
    }
    if (head.trim() !== '' || body !== null) out.push({ head, body });
  }
  return out;
}

/** Splits a selector list at top-level commas (not inside `:is(a, b)`). */
function selectors(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ',' && depth === 0) {
      out.push(list.slice(from, i));
      from = i + 1;
    }
  }
  out.push(list.slice(from));
  return out;
}

function prune(css: string): string {
  let result = '';
  for (const { head, body } of chunks(css)) {
    const trimmed = head.trim();
    if (body === null) {
      result += `${head};`;
    } else if (/^@(media|supports|layer|container)\b/.test(trimmed)) {
      const inner = prune(body);
      if (inner.trim() !== '') result += `${head}{${inner}}`;
    } else if (/^@keyframes\b/.test(trimmed)) {
      if (!DROPPED.test(trimmed)) result += `${head}{${body}}`;
    } else if (trimmed.startsWith('@')) {
      result += `${head}{${body}}`;
    } else {
      const kept = selectors(head).filter((s) => !DROPPED.test(s));
      if (kept.length > 0) result += `${kept.join(',')}{${body}}`;
    }
  }
  return result;
}

/** Returns MapLibre's stylesheet without the rules of the controls the app never creates. */
export function pruneMaplibreCss(css: string): string {
  return prune(css);
}

export function pruneMaplibreCssPlugin(): Plugin {
  return {
    name: 'prune-maplibre-css',
    enforce: 'pre',
    transform(code, id) {
      const file = id.split('?')[0] ?? '';
      if (!/maplibre-gl[\\/]dist[\\/]maplibre-gl\.css$/.test(file)) return null;
      return { code: pruneMaplibreCss(code), map: null };
    },
  };
}
