import {
  ROOM_ANCHOR_KINDS,
  ROOM_THEMES,
  type RoomAnchorKind,
  type RoomTheme,
} from '../data/roomPlaces';

/**
 * Chat rooms (ADR 0025). Talks to /api/v1/rooms. A room is a theme, a fixed anchor and a number; the
 * members' share code is shown only to members. No typed text and no position is sent or kept.
 */
export interface RoomRow {
  readonly id: string;
  readonly theme: RoomTheme;
  readonly anchorKind: RoomAnchorKind;
  readonly anchorId: string;
  readonly seq: number;
  readonly members: number;
}
export interface MyRoom extends RoomRow {
  readonly code: string;
}
export interface RoomDirectory {
  readonly capacity: number;
  /** Typed chat is switched on (ADR 0025 amendment). */
  readonly chat: boolean;
  readonly mine: MyRoom | null;
  readonly rooms: readonly RoomRow[];
}
export type JoinOutcome =
  | { readonly status: 'joined'; readonly room: MyRoom }
  | { readonly status: 'agreement' | 'already' | 'full' | 'invalid' | 'locked' | 'error' };

/** The wording version the person agrees to before joining (matches the Worker). */
export const ROOM_NOTICE_VERSION = 'room-2';

type Fetch = typeof fetch;
const defaultFetch: Fetch = (input, init) => fetch(input, init);
const TIMEOUT_MS = 10_000;

function call(request: Fetch, path: string, method: 'GET' | 'POST', body?: unknown) {
  return request(path, {
    method,
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function parseRoom(value: unknown): RoomRow | null {
  if (!isRecord(value)) return null;
  const { id, theme, anchorKind, anchorId, seq, members } = value;
  if (
    typeof id !== 'string' ||
    !(ROOM_THEMES as readonly unknown[]).includes(theme) ||
    !(ROOM_ANCHOR_KINDS as readonly unknown[]).includes(anchorKind) ||
    typeof anchorId !== 'string' ||
    typeof seq !== 'number' ||
    !Number.isInteger(seq) ||
    typeof members !== 'number' ||
    !Number.isInteger(members)
  ) {
    return null;
  }
  return {
    id,
    theme: theme as RoomTheme,
    anchorKind: anchorKind as RoomAnchorKind,
    anchorId,
    seq,
    members,
  };
}

const CODE = /^R[A-HJKMNP-Z2-9]{7}$/;

function parseMine(value: unknown): MyRoom | null {
  const room = parseRoom(value);
  const code = isRecord(value) ? value['code'] : undefined;
  return room === null || typeof code !== 'string' || !CODE.test(code) ? null : { ...room, code };
}

/**
 * The person's room and the open rooms. Returns null when rooms are not available (switched off,
 * signed out or the server cannot answer), so the screen never claims "no rooms" falsely.
 */
export async function loadRooms(
  request: Fetch = defaultFetch,
): Promise<RoomDirectory | 'signin' | null> {
  try {
    const response = await call(request, '/api/v1/rooms', 'GET');
    if (response.status === 401) return 'signin';
    if (response.status !== 200) return null;
    const body: unknown = await response.json();
    if (!isRecord(body) || !Array.isArray(body['rooms'])) return null;
    const rooms = body['rooms'].map(parseRoom);
    if (rooms.some((room) => room === null)) return null;
    const mine = body['mine'] === null ? null : parseMine(body['mine']);
    if (body['mine'] !== null && mine === null) return null;
    const capacity = typeof body['capacity'] === 'number' ? body['capacity'] : 25;
    return { capacity, chat: body['chat'] === true, mine, rooms: rooms as RoomRow[] };
  } catch {
    return null;
  }
}

async function outcome(response: Response): Promise<JoinOutcome> {
  if (response.status === 201) {
    const body: unknown = await response.json();
    const room = isRecord(body) ? parseMine(body['room']) : null;
    return room === null ? { status: 'error' } : { status: 'joined', room };
  }
  let code = '';
  try {
    const body: unknown = await response.json();
    const error = isRecord(body) ? body['error'] : undefined;
    code = isRecord(error) && typeof error['code'] === 'string' ? error['code'] : '';
  } catch {
    // No readable body: treated as a general error below.
  }
  if (code === 'AGREEMENT_REQUIRED') return { status: 'agreement' };
  if (code === 'ALREADY_IN_ROOM') return { status: 'already' };
  if (code === 'ROOM_FULL') return { status: 'full' };
  if (code === 'CHAT_LOCKED') return { status: 'locked' };
  if (code === 'INVALID_CODE' || code === 'INVALID_REQUEST') return { status: 'invalid' };
  return { status: 'error' };
}

export async function joinRoom(
  theme: RoomTheme,
  anchorKind: RoomAnchorKind,
  anchorId: string,
  request: Fetch = defaultFetch,
): Promise<JoinOutcome> {
  try {
    return await outcome(
      await call(request, '/api/v1/rooms/join', 'POST', { theme, anchorKind, anchorId }),
    );
  } catch {
    return { status: 'error' };
  }
}

export async function joinRoomByCode(
  code: string,
  request: Fetch = defaultFetch,
): Promise<JoinOutcome> {
  try {
    return await outcome(await call(request, '/api/v1/rooms/join', 'POST', { code }));
  } catch {
    return { status: 'error' };
  }
}

/** True when the person left (or was not in a room, which is the same result for them). */
export async function leaveRoom(request: Fetch = defaultFetch): Promise<boolean> {
  try {
    const response = await call(request, '/api/v1/rooms/leave', 'POST', {});
    return response.status === 204 || response.status === 404;
  } catch {
    return false;
  }
}

/** Records the person's agreement to the room wording, or its withdrawal. */
export async function recordRoomConsent(
  locale: 'te' | 'en' | 'hi',
  decision: 'granted' | 'withdrawn' = 'granted',
  request: Fetch = defaultFetch,
): Promise<boolean> {
  try {
    const response = await call(request, '/api/v1/me/consents', 'POST', {
      purposeId: 'rooms',
      noticeVersion: ROOM_NOTICE_VERSION,
      locale,
      decision,
    });
    return response.status === 201;
  } catch {
    return false;
  }
}

/** "R7K4X9QM" is shown as "R7K4-X9QM" so it is easy to read out and type. */
export function formatRoomCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/** One message as the Worker returns it: a short code for the sender in this room, never an account. */
export interface ChatMessage {
  readonly id: string;
  readonly who: string;
  readonly name: string;
  readonly text: string;
  readonly at: string;
  readonly reply: { readonly id: string; readonly name: string; readonly text: string } | null;
}
export interface ChatPerson {
  readonly who: string;
  readonly name: string;
}
export interface ChatFeed {
  readonly me: string;
  readonly members: readonly ChatPerson[];
  readonly messages: readonly ChatMessage[];
}
export type SendOutcome =
  | { readonly status: 'sent'; readonly message: ChatMessage }
  | {
      readonly status:
        'agreement' | 'locked' | 'refused' | 'slow' | 'limit' | 'not-in-room' | 'error';
    };
export type ReportReason = 'abuse' | 'vulgar' | 'spam' | 'other';
export const REPORT_REASONS: readonly ReportReason[] = ['abuse', 'vulgar', 'spam', 'other'];
export type ReportOutcome = 'received' | 'duplicate' | 'limit' | 'error';

function parseMessage(value: unknown): ChatMessage | null {
  if (!isRecord(value)) return null;
  const { id, who, name, text, at, reply } = value;
  if (
    typeof id !== 'string' ||
    typeof who !== 'string' ||
    typeof name !== 'string' ||
    typeof text !== 'string' ||
    typeof at !== 'string'
  ) {
    return null;
  }
  let quoted: ChatMessage['reply'] = null;
  if (reply !== null && reply !== undefined) {
    if (
      !isRecord(reply) ||
      typeof reply['id'] !== 'string' ||
      typeof reply['name'] !== 'string' ||
      typeof reply['text'] !== 'string'
    ) {
      return null;
    }
    quoted = { id: reply['id'], name: reply['name'], text: reply['text'] };
  }
  return { id, who, name, text, at, reply: quoted };
}

/** The room's messages, newer than `since` when given. Null when they cannot be read. */
export async function loadChat(
  since: string | null,
  request: Fetch = defaultFetch,
): Promise<ChatFeed | 'not-in-room' | null> {
  try {
    const query = since === null ? '' : `?since=${encodeURIComponent(since)}`;
    const response = await call(request, `/api/v1/rooms/messages${query}`, 'GET');
    if (response.status === 409) return 'not-in-room';
    if (response.status !== 200) return null;
    const body: unknown = await response.json();
    if (!isRecord(body) || typeof body['me'] !== 'string') return null;
    if (!Array.isArray(body['messages']) || !Array.isArray(body['members'])) return null;
    const messages = body['messages'].map(parseMessage);
    if (messages.some((m) => m === null)) return null;
    const members: ChatPerson[] = [];
    for (const m of body['members'] as unknown[]) {
      if (!isRecord(m) || typeof m['who'] !== 'string' || typeof m['name'] !== 'string')
        return null;
      members.push({ who: m['who'], name: m['name'] });
    }
    return { me: body['me'], members, messages: messages as ChatMessage[] };
  } catch {
    return null;
  }
}

async function errorCode(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    const error = isRecord(body) ? body['error'] : undefined;
    return isRecord(error) && typeof error['code'] === 'string' ? error['code'] : '';
  } catch {
    return '';
  }
}

export async function sendChat(
  text: string,
  replyTo: string | null,
  request: Fetch = defaultFetch,
): Promise<SendOutcome> {
  try {
    const response = await call(request, '/api/v1/rooms/messages', 'POST', {
      text,
      ...(replyTo === null ? {} : { replyTo }),
    });
    if (response.status === 201) {
      const body: unknown = await response.json();
      const message = isRecord(body) ? parseMessage(body['message']) : null;
      return message === null ? { status: 'error' } : { status: 'sent', message };
    }
    if (response.status === 429) {
      return { status: response.headers.get('Retry-After') === '3' ? 'slow' : 'limit' };
    }
    const code = await errorCode(response);
    if (code === 'AGREEMENT_REQUIRED') return { status: 'agreement' };
    if (code === 'CHAT_LOCKED') return { status: 'locked' };
    if (code === 'MESSAGE_NOT_ALLOWED') return { status: 'refused' };
    if (code === 'NOT_IN_ROOM') return { status: 'not-in-room' };
    return { status: 'error' };
  } catch {
    return { status: 'error' };
  }
}

/** Reports one person in the room. The person is never told who reported them. */
export async function reportPerson(
  who: string,
  reason: ReportReason,
  request: Fetch = defaultFetch,
): Promise<ReportOutcome> {
  try {
    const response = await call(request, '/api/v1/rooms/report', 'POST', { who, reason });
    if (response.status === 429) return 'limit';
    if (response.status !== 201) return 'error';
    const body: unknown = await response.json();
    return isRecord(body) && body['status'] === 'duplicate' ? 'duplicate' : 'received';
  } catch {
    return 'error';
  }
}
