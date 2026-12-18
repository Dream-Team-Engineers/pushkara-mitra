import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * D1 migration hygiene (gap review 11 Dec 2026). Wrangler applies files in name order and records
 * them by name, so an applied file must never be renamed. Two files already share 0012 and are
 * applied on staging and production; they stay as they are. Every new file takes the next free
 * number, and no new file drops or renames a table (expand-only, so the running Worker never breaks
 * between applying a migration and deploying the code that uses it).
 */
const DIR = join(import.meta.dirname, '..', '..', 'migrations');
const FILES = readdirSync(DIR)
  .filter((name) => name.endsWith('.sql'))
  .sort();
/** Applied before this guard existed; listed so nobody "fixes" them by renaming. */
const LEGACY_SHARED_NUMBERS = new Map([
  ['0012', ['0012_google_freebies.sql', '0012_group_code_version.sql']],
]);
/** Table rebuilds that were reviewed when they shipped (copy, drop, rename in one file). */
const REVIEWED_REBUILDS = new Set([
  '0007_partners.sql',
  '0008_partner_roles.sql',
  '0010_partner_push.sql',
  '0019_chat_rooms.sql',
]);

const number = (name: string): string => name.slice(0, 4);
const sqlOnly = (text: string): string =>
  text
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');

describe('migrations/', () => {
  it('names every file NNNN_snake_case.sql', () => {
    for (const name of FILES) expect(name).toMatch(/^\d{4}_[a-z0-9_]+\.sql$/);
  });

  it('uses each number once, apart from the applied 0012 pair', () => {
    const byNumber = new Map<string, string[]>();
    for (const name of FILES)
      byNumber.set(number(name), [...(byNumber.get(number(name)) ?? []), name]);
    for (const [num, names] of byNumber) {
      if (names.length > 1) expect(LEGACY_SHARED_NUMBERS.get(num)).toEqual(names);
    }
  });

  it('numbers new files without gaps after the last one', () => {
    const numbers = [...new Set(FILES.map((name) => Number(number(name))))];
    expect(numbers).toEqual(numbers.map((_, index) => index + 1));
  });

  it('keeps new files expand-only (no DROP TABLE, DROP COLUMN or RENAME)', () => {
    for (const name of FILES) {
      if (REVIEWED_REBUILDS.has(name)) continue;
      const sql = sqlOnly(readFileSync(join(DIR, name), 'utf8'));
      expect(sql, name).not.toMatch(/\bDROP\s+(TABLE|COLUMN)\b|\bRENAME\b/i);
    }
  });

  it('never stores a location column', () => {
    for (const name of FILES) {
      const sql = sqlOnly(readFileSync(join(DIR, name), 'utf8'));
      expect(sql, name).not.toMatch(
        /\b(lat|lng|lon|latitude|longitude|coords?)\s+(REAL|TEXT|INTEGER|NUMERIC)/i,
      );
    }
  });
});

describe('where migrations are applied automatically', () => {
  const workflow = (name: string): string =>
    readFileSync(join(import.meta.dirname, '..', '..', '.github', 'workflows', name), 'utf8');

  it('the staging deploy applies migrations to staging before it deploys the Worker', () => {
    const staging = workflow('deploy-staging.yml');
    const apply = staging.indexOf('npx wrangler d1 migrations apply DB --env staging --remote');
    expect(apply).toBeGreaterThan(-1);
    expect(apply).toBeLessThan(staging.indexOf('npx wrangler deploy --env staging'));
  });

  it('no workflow applies migrations to production (that stays a manual, approved step)', () => {
    const dir = join(import.meta.dirname, '..', '..', '.github', 'workflows');
    for (const name of readdirSync(dir).filter((file) => /\.ya?ml$/.test(file))) {
      expect(workflow(name), name).not.toMatch(/migrations\s+apply[^\n]*--env\s+production/);
    }
  });
});
