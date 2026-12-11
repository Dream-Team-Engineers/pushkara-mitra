import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FLAG_VARIABLES, type KillSwitch } from '../../src/flags';

/**
 * N12 (launch tasks, 2026-12-11): the prototype leftovers stay out of v1. Pilgrim Pass, SOS
 * dispatch, photo upload, missing persons, partner contact forms, payments and donations are off
 * in the production Worker and literal `false` in the frontend, so no build mode can switch them
 * on. Help points stay off in production until N9 has an official source. Turning any of these on
 * is a deliberate change to this test with the owner's approval and its legal review linked.
 */
const ROOT = join(import.meta.dirname, '..', '..');
const read = (file: string): string => readFileSync(join(ROOT, file), 'utf8');

/** Worker switches that must not be set in the production vars (a missing value means off). */
const OFF_IN_PRODUCTION: readonly KillSwitch[] = [
  'pilgrim-pass',
  'sos',
  'photo-upload',
  'missing-person-reports',
  'payments',
  'donations',
  'crowd',
  'help-points',
];

/** Frontend flags that must stay literal `false` in the source, not read from a build variable. */
const LITERAL_OFF = [
  'pilgrimPass',
  'sosDispatch',
  'photoUpload',
  'missingPersons',
  'partnerContact',
  'payments',
  'donations',
] as const;

/** Assignment lines of one `[...vars]` table, comments removed. */
function varsBlock(toml: string, header: string): string {
  const start = toml.indexOf(header);
  if (start === -1) return '';
  const rest = toml.slice(start + header.length);
  const end = rest.search(/^\[/m);
  return (end === -1 ? rest : rest.slice(0, end))
    .split('\n')
    .filter((line) => !line.trim().startsWith('#'))
    .join('\n');
}

describe('v1 scope: prototype leftovers stay off (N12)', () => {
  const wrangler = read('wrangler.toml');
  const production = varsBlock(wrangler, '[env.production.vars]');

  it('finds the production vars table', () => {
    expect(production).toMatch(/FLAG_GROUPS\s*=\s*"enabled"/);
  });

  it.each(OFF_IN_PRODUCTION)('%s is not set for production', (flag) => {
    expect(production).not.toMatch(new RegExp(`^\\s*${FLAG_VARIABLES[flag]}\\s*=`, 'm'));
  });

  it('has no top-level vars table that a bare deploy could pick up', () => {
    expect(wrangler).not.toMatch(/^\[vars\]/m);
  });

  it.each(LITERAL_OFF)('frontend %s is the literal false', (name) => {
    const flags = read('web/src/shared/flags/flags.ts');
    expect(flags).toMatch(new RegExp(`^\\s*${name}: false,$`, 'm'));
  });

  it('passes no build variable for the prototype features', () => {
    const vite = read('vite.config.ts');
    expect(vite).not.toMatch(/VITE_(PILGRIM|SOS|PHOTO|MISSING|PAYMENT|DONATION|PARTNER_CONTACT)/);
  });
});
