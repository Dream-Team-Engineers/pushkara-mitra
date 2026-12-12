import { randomId } from './ids';
import type { SosCategory } from './repository';

/**
 * The staff dashboard's SOS tab (ADR 0015). Lists reports from the last 24 hours, waiting ones
 * first, and lets a signed-in staff member acknowledge one. A report carries only its reference,
 * category and times: no location, contact, device or free text.
 */
export interface SosRow {
  readonly id: string;
  readonly category: SosCategory;
  readonly createdAt: string;
  readonly acknowledgedAt: string | null;
}

export interface SosOverview {
  readonly waiting: readonly SosRow[];
  readonly acknowledged: readonly SosRow[];
}

const WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_ROWS = 100;

export async function sosOverview(db: D1Database, nowMs: number): Promise<SosOverview> {
  const since = new Date(nowMs - WINDOW_MS).toISOString();
  const rows = await db
    .prepare(
      `SELECT id, category, created_at, acknowledged_at FROM sos_request
       WHERE created_at >= ? ORDER BY created_at DESC LIMIT ?`,
    )
    .bind(since, MAX_ROWS)
    .all<{
      id: string;
      category: SosCategory;
      created_at: string;
      acknowledged_at: string | null;
    }>();
  const all = rows.results.map((r) => ({
    id: r.id,
    category: r.category,
    createdAt: r.created_at,
    acknowledgedAt: r.acknowledged_at,
  }));
  return {
    // Oldest waiting first: the person who has waited longest is at the top.
    waiting: all.filter((r) => r.acknowledgedAt === null).reverse(),
    acknowledged: all.filter((r) => r.acknowledgedAt !== null),
  };
}

/** Marks a waiting report acknowledged and records who did it. False if it was not waiting. */
export async function acknowledgeSos(
  db: D1Database,
  admin: string,
  id: string,
  nowMs: number,
): Promise<boolean> {
  const at = new Date(nowMs).toISOString();
  const result = await db
    .prepare(
      "UPDATE sos_request SET status = 'acknowledged', acknowledged_at = ? WHERE id = ? AND status = 'received'",
    )
    .bind(at, id)
    .run();
  if (result.meta.changes !== 1) return false;
  await db
    .prepare('INSERT INTO sos_audit (id, sos_id, admin, action, at) VALUES (?, ?, ?, ?, ?)')
    .bind(randomId(), id, admin, 'acknowledged', at)
    .run();
  return true;
}
