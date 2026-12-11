import { z } from 'zod';
import { sha256Hex } from '../db/ids';
import { getGoogleAccessToken, SHEETS_READONLY_SCOPE } from './auth';

/**
 * Google Sheets as Admin CMS (cron pull into D1).
 * Runs ONLY inside the Worker. Never exposes Sheet ID or GOOGLE_SA_JSON to clients.
 * Keeps last good D1 data if fetch fails, skips D1 writes when the response body hash is unchanged,
 * validates every row with zod, and logs skipped invalid rows to fetch_log.
 */
const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';
const FETCH_TIMEOUT_MS = 10_000;

export const SHEET_TABS = [
  'notices',
  'timetable_train',
  'timetable_bus',
  'timetable_flight',
  'darshan_timings',
  'translations_override',
] as const;
/**
 * The river gauge tab is synced on its own (only where FLAG_RIVER is on and no RIVER_FEED_URL is set),
 * so a Sheet without that tab never breaks the notice or timetable syncs.
 */
export const RIVER_TAB = 'river_gauge';
export type SheetTab = (typeof SHEET_TABS)[number] | typeof RIVER_TAB;
const KNOWN_TABS: readonly string[] = [...SHEET_TABS, RIVER_TAB];

const NOTICE_TABS: readonly SheetTab[] = ['notices'];
const TIMETABLE_TABS: readonly SheetTab[] = [
  'timetable_train',
  'timetable_bus',
  'timetable_flight',
  'darshan_timings',
  'translations_override',
];

const verifiedDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'verified_on must be YYYY-MM-DD')
  .refine((v) => {
    const parsed = Date.parse(`${v}T00:00:00Z`);
    return !Number.isNaN(parsed) && new Date(parsed).toISOString().slice(0, 10) === v;
  }, 'verified_on must be a valid calendar date');

const optText = (max = 500) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v === undefined || v === '' ? null : v));

const TOPIC_SLUG = /^[a-z0-9_-]{1,24}$/;

export const noticeRowSchema = z.object({
  id: z.string().trim().min(1).max(64),
  title_en: z.string().trim().min(1).max(200),
  title_te: optText(300),
  title_hi: optText(300),
  body_en: z.string().trim().min(1).max(1200),
  body_te: optText(1500),
  body_hi: optText(1500),
  severity: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.enum(['info', 'advisory', 'severe', 'extreme'])),
  topic: z
    .string()
    .trim()
    .toLowerCase()
    .optional()
    .transform((v) => (v === undefined || v === '' ? 'all' : v))
    .refine((v) => TOPIC_SLUG.test(v), 'topic must be a coarse slug (e.g. all, rjy, kovvur)'),
  source: z.string().trim().min(1).max(200),
  verified_on: verifiedDateSchema,
  active: z
    .union([z.boolean(), z.number(), z.string()])
    .optional()
    .transform((v) => {
      if (v === undefined || v === '') return 1;
      const s = String(v).trim().toLowerCase();
      if (s === '0' || s === 'false' || s === 'no') return 0;
      if (s === '1' || s === 'true' || s === 'yes') return 1;
      return -1;
    })
    .refine((v) => v === 0 || v === 1, 'active must be 0/1 or true/false'),
});

export const timetableRowSchema = z.object({
  id: z.string().trim().min(1).max(64),
  service_no: z.string().trim().min(1).max(40),
  name_en: z.string().trim().min(1).max(160),
  name_te: optText(240),
  name_hi: optText(240),
  origin: z.string().trim().min(1).max(100),
  destination: z.string().trim().min(1).max(100),
  departs: z.string().trim().min(1).max(40),
  arrives: z.string().trim().min(1).max(40),
  frequency: optText(80),
  verified_on: verifiedDateSchema,
  source: z.string().trim().min(1).max(200),
});

export const darshanRowSchema = z.object({
  id: z.string().trim().min(1).max(64),
  temple_or_ghat: z.string().trim().min(1).max(160),
  slot_name_en: z.string().trim().min(1).max(160),
  slot_name_te: optText(240),
  slot_name_hi: optText(240),
  start_time: z.string().trim().min(1).max(40),
  end_time: z.string().trim().min(1).max(40),
  days: z
    .string()
    .trim()
    .max(80)
    .optional()
    .transform((v) => (v === undefined || v === '' ? 'daily' : v)),
  notes_en: optText(400),
  notes_te: optText(500),
  notes_hi: optText(500),
  verified_on: verifiedDateSchema,
  source: z.string().trim().min(1).max(200),
});

export const translationOverrideRowSchema = z.object({
  key: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(/^[a-zA-Z0-9._-]+$/),
  lang: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.enum(['te', 'hi'])),
  text: z.string().trim().min(1).max(2000),
  reviewer: z.string().trim().min(1).max(80),
  verified_on: verifiedDateSchema,
});

/**
 * One row per gauge, copied by staff from the CWC daily flood bulletin. Levels are metres. observed_at
 * must carry its time zone (e.g. 2026-12-11T08:00+05:30) so the reading is never shifted. source names
 * the bulletin and its date. Freshness and plausibility are checked again when the route reads it.
 */
const metres = z
  .string()
  .trim()
  .regex(/^-?\d{1,3}(\.\d{1,3})?$/, 'must be metres, e.g. 14.25')
  .transform(Number);

export const riverGaugeRowSchema = z.object({
  station: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.enum(['rajahmundry', 'dowleswaram'])),
  level_m: metres,
  warning_m: metres,
  danger_m: metres,
  trend: z
    .string()
    .trim()
    .toLowerCase()
    .optional()
    .transform((v) => (v === undefined || v === '' ? null : v))
    .refine(
      (v) => v === null || v === 'rising' || v === 'steady' || v === 'falling',
      'trend must be rising, steady or falling',
    ),
  observed_at: z
    .string()
    .trim()
    .regex(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:\d{2})$/,
      'observed_at must be ISO 8601 with a time zone',
    )
    .refine((v) => !Number.isNaN(Date.parse(v)), 'observed_at must be a valid time')
    .transform((v) => new Date(Date.parse(v)).toISOString()),
  source: z.string().trim().min(1).max(200),
});

export type RiverGaugeRow = z.infer<typeof riverGaugeRowSchema>;
export type NoticeRow = z.infer<typeof noticeRowSchema>;
export type TimetableRow = z.infer<typeof timetableRowSchema>;
export type DarshanRow = z.infer<typeof darshanRowSchema>;
export type TranslationOverrideRow = z.infer<typeof translationOverrideRowSchema>;

const batchGetResponseSchema = z.object({
  valueRanges: z
    .array(
      z.object({
        range: z.string().optional(),
        values: z.array(z.array(z.string())).optional(),
      }),
    )
    .default([]),
});

export interface ParsedTabResult<T> {
  readonly valid: readonly T[];
  readonly skipped: readonly { readonly rowNumber: number; readonly reason: string }[];
}

/** Converts a 2D array (first row = column headers) into validated rows using zod. */
export function parseSheetRows<T>(
  values: readonly (readonly string[])[] | undefined,
  schema: z.ZodType<T>,
): ParsedTabResult<T> {
  if (values === undefined || values.length < 2) {
    return { valid: [], skipped: [] };
  }
  const headerRow = values[0] ?? [];
  const headers = headerRow.map((h) => h.trim().toLowerCase());
  const valid: T[] = [];
  const skipped: { rowNumber: number; reason: string }[] = [];

  for (let i = 1; i < values.length; i++) {
    const row = values[i] ?? [];
    if (row.every((cell) => cell.trim() === '')) continue;
    const obj: Record<string, string> = {};
    for (let col = 0; col < headers.length; col++) {
      const key = headers[col];
      if (key !== undefined && key !== '') {
        obj[key] = row[col] ?? '';
      }
    }
    const result = schema.safeParse(obj);
    if (result.success) {
      valid.push(result.data);
    } else {
      const fields = result.error.issues.map((issue) => issue.path.join('.') || 'row').join(', ');
      skipped.push({ rowNumber: i + 1, reason: `invalid: ${fields}`.slice(0, 120) });
    }
  }
  return { valid, skipped };
}

export interface SheetsSyncEnv {
  readonly DB?: D1Database | undefined;
  readonly GOOGLE_SA_JSON?: string | undefined;
  readonly GOOGLE_SHEET_ID?: string | undefined;
}

export interface SyncResult {
  readonly status: 'ok' | 'unchanged' | 'partial' | 'error';
  readonly rowsOk: number;
  readonly rowsSkipped: number;
  readonly detail?: string;
}

function buildBatchGetUrl(sheetId: string, tabs: readonly SheetTab[]): string {
  const params = new URLSearchParams({ majorDimension: 'ROWS' });
  for (const tab of tabs) {
    params.append('ranges', `${tab}!A:Z`);
  }
  return `${SHEETS_API_BASE}/${encodeURIComponent(sheetId)}/values:batchGet?${params.toString()}`;
}

async function writeFetchLog(
  db: D1Database,
  source: string,
  status: 'ok' | 'unchanged' | 'partial' | 'error' | 'quota_blocked',
  rowsOk: number,
  rowsSkipped: number,
  detail: string | null,
  nowIso: string,
): Promise<void> {
  await db
    .prepare(
      'INSERT INTO fetch_log (source, status, rows_ok, rows_skipped, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .bind(source, status, rowsOk, rowsSkipped, detail, nowIso)
    .run();
}

function tabFromRange(range: string | undefined, fallback: SheetTab): SheetTab {
  if (range === undefined) return fallback;
  const raw = (range.split('!')[0] ?? '').replace(/^'+|'+$/g, '').trim();
  return KNOWN_TABS.includes(raw) ? (raw as SheetTab) : fallback;
}

export async function syncSheetsTabs(
  env: SheetsSyncEnv,
  tabs: readonly SheetTab[],
  feedName: string,
  fetcher: typeof fetch = fetch,
  nowMs: number = Date.now(),
): Promise<SyncResult> {
  const db = env.DB;
  if (db === undefined) {
    return { status: 'error', rowsOk: 0, rowsSkipped: 0, detail: 'DB not configured' };
  }
  const nowIso = new Date(nowMs).toISOString();
  const sheetId = env.GOOGLE_SHEET_ID?.trim();
  if (sheetId === undefined || sheetId === '') {
    await writeFetchLog(db, feedName, 'error', 0, 0, 'GOOGLE_SHEET_ID not configured', nowIso);
    return { status: 'error', rowsOk: 0, rowsSkipped: 0, detail: 'GOOGLE_SHEET_ID not configured' };
  }

  let bodyText: string;
  try {
    const token = await getGoogleAccessToken(
      env.GOOGLE_SA_JSON,
      SHEETS_READONLY_SCOPE,
      fetcher,
      nowMs,
    );
    const response = await fetcher(buildBatchGetUrl(sheetId, tabs), {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`Sheets API returned ${String(response.status)}`);
    }
    bodyText = await response.text();
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 200) : 'Sheets fetch failed';
    await writeFetchLog(db, feedName, 'error', 0, 0, msg, nowIso);
    return { status: 'error', rowsOk: 0, rowsSkipped: 0, detail: msg };
  }

  const bodyHash = await sha256Hex(bodyText);
  const prev = await db
    .prepare('SELECT body_hash FROM cms_sync_state WHERE feed = ?')
    .bind(feedName)
    .first<{ body_hash: string }>();
  if (prev?.body_hash === bodyHash) {
    await db
      .prepare('UPDATE cms_sync_state SET last_checked_at = ? WHERE feed = ?')
      .bind(nowIso, feedName)
      .run();
    await writeFetchLog(db, feedName, 'unchanged', 0, 0, 'ETag hash unchanged', nowIso);
    return { status: 'unchanged', rowsOk: 0, rowsSkipped: 0 };
  }

  let parsedBody: z.infer<typeof batchGetResponseSchema>;
  try {
    const json: unknown = JSON.parse(bodyText);
    parsedBody = batchGetResponseSchema.parse(json);
  } catch {
    await writeFetchLog(db, feedName, 'error', 0, 0, 'Sheets response JSON invalid', nowIso);
    return { status: 'error', rowsOk: 0, rowsSkipped: 0, detail: 'Sheets response JSON invalid' };
  }

  const statements: D1PreparedStatement[] = [];
  let rowsOk = 0;
  let rowsSkipped = 0;
  const skippedNotes: string[] = [];

  for (let idx = 0; idx < tabs.length; idx++) {
    const fallbackTab = tabs[idx];
    if (fallbackTab === undefined) continue;
    const rangeObj = parsedBody.valueRanges[idx];
    const tab = tabFromRange(rangeObj?.range, fallbackTab);
    const values = rangeObj?.values;

    if (tab === 'notices') {
      const res = parseSheetRows(values, noticeRowSchema);
      rowsOk += res.valid.length;
      rowsSkipped += res.skipped.length;
      for (const s of res.skipped) skippedNotes.push(`${tab}#${String(s.rowNumber)}(${s.reason})`);
      statements.push(db.prepare('DELETE FROM cms_notice'));
      for (const row of res.valid) {
        statements.push(
          db
            .prepare(
              `INSERT INTO cms_notice (id, title_en, title_te, title_hi, body_en, body_te, body_hi, severity, topic, source, verified_on, active, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(
              row.id,
              row.title_en,
              row.title_te,
              row.title_hi,
              row.body_en,
              row.body_te,
              row.body_hi,
              row.severity,
              row.topic,
              row.source,
              row.verified_on,
              row.active,
              nowIso,
            ),
        );
      }
    } else if (tab === 'timetable_train' || tab === 'timetable_bus' || tab === 'timetable_flight') {
      const mode = tab === 'timetable_train' ? 'train' : tab === 'timetable_bus' ? 'bus' : 'flight';
      const res = parseSheetRows(values, timetableRowSchema);
      rowsOk += res.valid.length;
      rowsSkipped += res.skipped.length;
      for (const s of res.skipped) skippedNotes.push(`${tab}#${String(s.rowNumber)}(${s.reason})`);
      statements.push(db.prepare('DELETE FROM cms_timetable WHERE mode = ?').bind(mode));
      for (const row of res.valid) {
        statements.push(
          db
            .prepare(
              `INSERT INTO cms_timetable (id, mode, service_no, name_en, name_te, name_hi, origin, destination, departs, arrives, frequency, verified_on, source, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(
              row.id,
              mode,
              row.service_no,
              row.name_en,
              row.name_te,
              row.name_hi,
              row.origin,
              row.destination,
              row.departs,
              row.arrives,
              row.frequency,
              row.verified_on,
              row.source,
              nowIso,
            ),
        );
      }
    } else if (tab === 'darshan_timings') {
      const res = parseSheetRows(values, darshanRowSchema);
      rowsOk += res.valid.length;
      rowsSkipped += res.skipped.length;
      for (const s of res.skipped) skippedNotes.push(`${tab}#${String(s.rowNumber)}(${s.reason})`);
      statements.push(db.prepare('DELETE FROM cms_darshan_timing'));
      for (const row of res.valid) {
        statements.push(
          db
            .prepare(
              `INSERT INTO cms_darshan_timing (id, temple_or_ghat, slot_name_en, slot_name_te, slot_name_hi, start_time, end_time, days, notes_en, notes_te, notes_hi, verified_on, source, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(
              row.id,
              row.temple_or_ghat,
              row.slot_name_en,
              row.slot_name_te,
              row.slot_name_hi,
              row.start_time,
              row.end_time,
              row.days,
              row.notes_en,
              row.notes_te,
              row.notes_hi,
              row.verified_on,
              row.source,
              nowIso,
            ),
        );
      }
    } else if (tab === RIVER_TAB) {
      const res = parseSheetRows(values, riverGaugeRowSchema);
      // One reading per station: a repeated station keeps its first row and the rest are skipped.
      const seen = new Set<string>();
      const rows = res.valid.filter((row) => !seen.has(row.station) && seen.add(row.station));
      rowsOk += rows.length;
      rowsSkipped += res.skipped.length + (res.valid.length - rows.length);
      for (const s of res.skipped) skippedNotes.push(`${tab}#${String(s.rowNumber)}(${s.reason})`);
      if (rows.length !== res.valid.length) skippedNotes.push(`${tab}(duplicate station)`);
      statements.push(db.prepare('DELETE FROM cms_river_gauge'));
      for (const row of rows) {
        statements.push(
          db
            .prepare(
              `INSERT INTO cms_river_gauge (station, level_m, warning_m, danger_m, trend, observed_at, source, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(
              row.station,
              row.level_m,
              row.warning_m,
              row.danger_m,
              row.trend,
              row.observed_at,
              row.source,
              nowIso,
            ),
        );
      }
    } else {
      const res = parseSheetRows(values, translationOverrideRowSchema);
      rowsOk += res.valid.length;
      rowsSkipped += res.skipped.length;
      for (const s of res.skipped) skippedNotes.push(`${tab}#${String(s.rowNumber)}(${s.reason})`);
      statements.push(db.prepare('DELETE FROM translations_override'));
      for (const row of res.valid) {
        statements.push(
          db
            .prepare(
              `INSERT INTO translations_override (key, lang, text, reviewer, verified_on, updated_at)
               VALUES (?, ?, ?, ?, ?, ?)`,
            )
            .bind(row.key, row.lang, row.text, row.reviewer, row.verified_on, nowIso),
        );
      }
    }
  }

  statements.push(
    db
      .prepare(
        `INSERT INTO cms_sync_state (feed, body_hash, last_checked_at, last_changed_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT (feed) DO UPDATE SET body_hash = excluded.body_hash, last_checked_at = excluded.last_checked_at, last_changed_at = excluded.last_changed_at`,
      )
      .bind(feedName, bodyHash, nowIso, nowIso),
  );

  const status: 'ok' | 'partial' = rowsSkipped > 0 ? 'partial' : 'ok';
  const detail =
    skippedNotes.length > 0 ? skippedNotes.slice(0, 10).join('; ').slice(0, 400) : null;
  statements.push(
    db
      .prepare(
        'INSERT INTO fetch_log (source, status, rows_ok, rows_skipped, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .bind(feedName, status, rowsOk, rowsSkipped, detail, nowIso),
  );

  await db.batch(statements);
  return { status, rowsOk, rowsSkipped, ...(detail === null ? {} : { detail }) };
}

export function syncNoticesFromSheets(
  env: SheetsSyncEnv,
  fetcher: typeof fetch = fetch,
  nowMs: number = Date.now(),
): Promise<SyncResult> {
  return syncSheetsTabs(env, NOTICE_TABS, 'sheets:notices', fetcher, nowMs);
}

export function syncTimetablesFromSheets(
  env: SheetsSyncEnv,
  fetcher: typeof fetch = fetch,
  nowMs: number = Date.now(),
): Promise<SyncResult> {
  return syncSheetsTabs(env, TIMETABLE_TABS, 'sheets:timetables', fetcher, nowMs);
}

export function syncAllSheets(
  env: SheetsSyncEnv,
  fetcher: typeof fetch = fetch,
  nowMs: number = Date.now(),
): Promise<SyncResult> {
  return syncSheetsTabs(env, SHEET_TABS, 'sheets:all', fetcher, nowMs);
}

/** River gauge readings from the `river_gauge` tab into cms_river_gauge (needs migration 0017). */
export function syncRiverFromSheets(
  env: SheetsSyncEnv,
  fetcher: typeof fetch = fetch,
  nowMs: number = Date.now(),
): Promise<SyncResult> {
  return syncSheetsTabs(env, [RIVER_TAB], 'sheets:river', fetcher, nowMs);
}
