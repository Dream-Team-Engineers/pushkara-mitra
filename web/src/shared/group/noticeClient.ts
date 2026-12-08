/**
 * Ready-made group messages (ADR 0023). Talks to /api/v1/groups/{id}/notices. A message is one of
 * five choices and at most a published ghat id: no typed text and no position. Kept in memory only.
 */
export const NOTICE_KINDS = ['safe', 'where', 'wait', 'meet', 'lost'] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];

export interface Notice {
  readonly id: string;
  readonly kind: NoticeKind;
  readonly ghatId: string | null;
  readonly from: string;
  readonly you: boolean;
  readonly at: string;
}

export type SendOutcome = 'sent' | 'limit' | 'error';

type Fetch = typeof fetch;
const defaultFetch: Fetch = (input, init) => fetch(input, init);
const TIMEOUT_MS = 10_000;
const url = (groupId: string) => `/api/v1/groups/${encodeURIComponent(groupId)}/notices`;

function isNotice(value: unknown): value is Notice {
  if (typeof value !== 'object' || value === null) return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row['id'] === 'string' &&
    (NOTICE_KINDS as readonly unknown[]).includes(row['kind']) &&
    (row['ghatId'] === null || typeof row['ghatId'] === 'string') &&
    typeof row['from'] === 'string' &&
    typeof row['you'] === 'boolean' &&
    typeof row['at'] === 'string' &&
    !Number.isNaN(Date.parse(row['at']))
  );
}

/** The group's messages, newest first. Throws when they cannot be checked. */
export async function loadNotices(
  groupId: string,
  request: Fetch = defaultFetch,
): Promise<readonly Notice[]> {
  const response = await request(url(groupId), {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status !== 200) throw new Error(`Messages failed: ${String(response.status)}`);
  const body = (await response.json()) as { notices?: unknown } | null;
  const list = body?.notices;
  if (!Array.isArray(list) || !list.every(isNotice)) {
    throw new Error('Messages do not match their contract');
  }
  return list;
}

export async function sendNotice(
  groupId: string,
  kind: NoticeKind,
  ghatId: string | null,
  request: Fetch = defaultFetch,
): Promise<SendOutcome> {
  try {
    const response = await request(url(groupId), {
      method: 'POST',
      credentials: 'same-origin',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, ghatId }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 201) return 'sent';
    return response.status === 429 ? 'limit' : 'error';
  } catch {
    return 'error';
  }
}
