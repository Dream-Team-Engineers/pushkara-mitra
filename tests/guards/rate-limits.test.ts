import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Shared request limits (gap review 11 Dec 2026): every deployed environment binds the three
 * Workers rate limiters, so limits hold across Worker copies instead of per isolate. Each binding
 * has its own namespace_id, so one environment's traffic never counts against another's.
 */
const TOML = readFileSync(join(import.meta.dirname, '..', '..', 'wrangler.toml'), 'utf8');
const ENVIRONMENTS = ['preview', 'staging', 'production'] as const;
const EXPECTED: Record<string, number> = {
  AUTH_RATE_LIMIT: 30,
  API_RATE_LIMIT: 60,
  SOS_RATE_LIMIT: 10,
};

interface Limiter {
  readonly name: string;
  readonly namespace: string;
  readonly limit: number;
  readonly period: number;
}

function limiters(env: string): Limiter[] {
  const header = new RegExp(String.raw`^\[\[env\.${env}\.ratelimits\]\]\s*$`, 'gm');
  const found: Limiter[] = [];
  for (const match of TOML.matchAll(header)) {
    const rest = TOML.slice(match.index + match[0].length);
    const next = rest.search(/^\[/m);
    const body = next === -1 ? rest : rest.slice(0, next);
    const simple = /simple\s*=\s*\{\s*limit\s*=\s*(\d+)\s*,\s*period\s*=\s*(\d+)\s*\}/.exec(body);
    found.push({
      name: /^name\s*=\s*"([^"]+)"/m.exec(body)?.[1] ?? '',
      namespace: /^namespace_id\s*=\s*"(\d+)"/m.exec(body)?.[1] ?? '',
      limit: Number(simple?.[1]),
      period: Number(simple?.[2]),
    });
  }
  return found;
}

describe('wrangler.toml rate-limit bindings', () => {
  for (const env of ENVIRONMENTS) {
    it(`${env} binds the auth, v1 and SOS limiters`, () => {
      const list = limiters(env);
      expect(Object.fromEntries(list.map((l) => [l.name, l.limit]))).toEqual(EXPECTED);
      for (const l of list) expect([10, 60]).toContain(l.period);
    });
  }

  it('gives every binding its own namespace_id', () => {
    const ids = ENVIRONMENTS.flatMap((env) => limiters(env).map((l) => l.namespace));
    expect(ids.every((id) => /^[1-9]\d*$/.test(id))).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('has no top-level ratelimits that environments would not inherit', () => {
    expect(TOML).not.toMatch(/^\[\[ratelimits\]\]/m);
  });
});
