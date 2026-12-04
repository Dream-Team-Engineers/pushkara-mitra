/**
 * Build-time / operator CLI script for Cloud Translation Basic (v2).
 * Reads missing Telugu/Hindi keys from `web/src/shared/i18n/{en,te,hi}.json`, or triggers the
 * Worker's admin translation endpoint (`/admin/translate` with `ADMIN_TOKEN`).
 *
 * Usage:
 *   ADMIN_BASE_URL=https://pushkara-mitra-staging.workers.dev ADMIN_TOKEN=... npx tsx worker/scripts/translate.ts
 *   # or offline/local dry-run inspect missing keys:
 *   npx tsx worker/scripts/translate.ts --dry-run
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TranslationCandidate } from '../../src/google/translate';

interface CatalogueFile {
  messages: Record<string, string>;
}

export function collectMissingCatalogueKeys(i18nDir: string): TranslationCandidate[] {
  const en = JSON.parse(readFileSync(join(i18nDir, 'en.json'), 'utf8')) as CatalogueFile;
  const te = JSON.parse(readFileSync(join(i18nDir, 'te.json'), 'utf8')) as CatalogueFile;
  const hi = JSON.parse(readFileSync(join(i18nDir, 'hi.json'), 'utf8')) as CatalogueFile;

  const missing: TranslationCandidate[] = [];
  for (const [key, sourceEn] of Object.entries(en.messages)) {
    if (sourceEn.trim() === '') continue;
    if ((te.messages[key] ?? '').trim() === '') {
      missing.push({ key, sourceEn, targetLang: 'te' });
    }
    if ((hi.messages[key] ?? '').trim() === '') {
      missing.push({ key, sourceEn, targetLang: 'hi' });
    }
  }
  return missing;
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');
  const i18nDir = join(process.cwd(), 'web', 'src', 'shared', 'i18n');
  const missingFromFiles = collectMissingCatalogueKeys(i18nDir);

  if (dryRun) {
    console.log(
      JSON.stringify(
        { dryRun: true, missingCatalogueCount: missingFromFiles.length, missingFromFiles },
        null,
        2,
      ),
    );
    return;
  }

  const baseUrl = process.env['ADMIN_BASE_URL'];
  const token = process.env['ADMIN_TOKEN'];
  if (!baseUrl || !token) {
    console.error('Set ADMIN_BASE_URL and ADMIN_TOKEN, or pass --dry-run.');
    process.exit(1);
  }

  const en = JSON.parse(readFileSync(join(i18nDir, 'en.json'), 'utf8')) as CatalogueFile;
  const curatedStrings = Object.entries(en.messages).map(([key, text]) => ({ key, en: text }));

  const res = await fetch(`${baseUrl.replace(/\/$/, '')}/admin/translate`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ curatedStrings }),
  });

  const text = await res.text();
  if (!res.ok) {
    console.error(`Translation endpoint failed (${String(res.status)}): ${text}`);
    process.exit(1);
  }
  console.log(text);
}

const isEntry = process.argv[1]?.endsWith('translate.ts') ?? false;
if (isEntry) {
  void main();
}
