/**
 * The staff dashboard's Chat tab (ADR 0025 amendment). Lists moderation cases: a person three
 * different people reported in one chat room. They were removed from the room and locked out of rooms
 * for 24 hours automatically. Staff read the evidence and then continue the ban or revoke it.
 * Cases show the first name and room only, never an account reference. All writes in this file touch
 * the chat_case table only (a guard test enforces it).
 */
export interface ChatEvidenceLine {
  readonly name: string;
  readonly text: string;
  readonly at: string;
  readonly reported: boolean;
}

export interface ChatCaseView {
  readonly id: string;
  readonly targetName: string;
  readonly roomLabel: string;
  readonly reports: number;
  readonly reasons: string;
  readonly status: 'locked' | 'banned' | 'revoked';
  readonly openedAt: string;
  readonly lockUntil: string;
  readonly decidedAt: string | null;
  readonly evidence: readonly ChatEvidenceLine[];
}

export interface ChatOverview {
  readonly available: boolean;
  readonly open: readonly ChatCaseView[];
  readonly decided: readonly ChatCaseView[];
}

const MAX_OPEN = 50;
const MAX_DECIDED = 20;
const EVIDENCE_LINES = 20;

type CaseRecord = {
  id: string;
  target_ref: string;
  target_name: string;
  room_id: string;
  room_label: string;
  reports: number;
  reasons: string;
  status: 'locked' | 'banned' | 'revoked';
  opened_at: string;
  lock_until: string;
  decided_at: string | null;
};

const toView = (r: CaseRecord, evidence: readonly ChatEvidenceLine[]): ChatCaseView => ({
  id: r.id,
  targetName: r.target_name,
  roomLabel: r.room_label,
  reports: r.reports,
  reasons: r.reasons,
  status: r.status,
  openedAt: r.opened_at,
  lockUntil: r.lock_until,
  decidedAt: r.decided_at,
  evidence,
});

/** The last lines in the room up to the time of the case, with the reported person's marked. */
async function evidenceFor(db: D1Database, r: CaseRecord): Promise<readonly ChatEvidenceLine[]> {
  const rows = await db
    .prepare(
      `SELECT sender_ref, sender_name, body, created_at FROM chat_message
       WHERE room_id = ? AND created_at <= ? ORDER BY created_at DESC, rowid DESC LIMIT ?`,
    )
    .bind(r.room_id, r.opened_at, EVIDENCE_LINES)
    .all<{ sender_ref: string; sender_name: string; body: string; created_at: string }>();
  return rows.results.reverse().map((m) => ({
    name: m.sender_name,
    text: m.body,
    at: m.created_at,
    reported: m.sender_ref === r.target_ref,
  }));
}

/** Open cases (locked or banned) and the latest decided ones. */
export async function chatOverview(db: D1Database): Promise<ChatOverview> {
  const there = await db
    .prepare("SELECT 1 AS n FROM sqlite_master WHERE type = 'table' AND name = 'chat_case'")
    .all();
  if (there.results.length === 0) return { available: false, open: [], decided: [] };
  const columns =
    'id, target_ref, target_name, room_id, room_label, reports, reasons, status, opened_at, lock_until, decided_at';
  const open = await db
    .prepare(
      `SELECT ${columns} FROM chat_case WHERE status IN ('locked','banned') ORDER BY opened_at DESC LIMIT ?`,
    )
    .bind(MAX_OPEN)
    .all<CaseRecord>();
  const decided = await db
    .prepare(
      `SELECT ${columns} FROM chat_case WHERE status = 'revoked' ORDER BY decided_at DESC LIMIT ?`,
    )
    .bind(MAX_DECIDED)
    .all<CaseRecord>();
  return {
    available: true,
    open: await Promise.all(open.results.map(async (r) => toView(r, await evidenceFor(db, r)))),
    decided: decided.results.map((r) => toView(r, [])),
  };
}

/**
 * Staff decision on a case. `continue` turns the 24-hour lock into a ban (only from a lock);
 * `revoke` lifts a lock or a ban at once. Returns false when nothing changed.
 */
export async function decideChatCase(
  db: D1Database,
  admin: string,
  id: string,
  choice: 'continue' | 'revoke',
  nowMs: number,
): Promise<boolean> {
  const at = new Date(nowMs).toISOString();
  const result =
    choice === 'continue'
      ? await db
          .prepare(
            "UPDATE chat_case SET status = 'banned', decided_at = ?, decided_by = ? WHERE id = ? AND status = 'locked'",
          )
          .bind(at, admin.slice(0, 64), id)
          .run()
      : await db
          .prepare(
            "UPDATE chat_case SET status = 'revoked', decided_at = ?, decided_by = ? WHERE id = ? AND status IN ('locked','banned')",
          )
          .bind(at, admin.slice(0, 64), id)
          .run();
  return result.meta.changes === 1;
}
