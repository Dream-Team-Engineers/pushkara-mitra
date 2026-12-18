import { groupJoinCode, randomId, sha256Hex } from '../db/ids';
import { PUBLISHED_CONTENT } from '../content/publishedContent';
import { checkChatText } from '../content/chatRules';
import {
  ROOM_ANCHOR_KINDS,
  ROOM_CAPACITY,
  ROOM_EVENT_ID,
  ROOM_MEMBERSHIP_SECONDS,
  ROOM_PLACES,
  ROOM_THEMES,
  type RoomAnchorKind,
  type RoomTheme,
} from '../content/roomPlaces';
import type {
  ChatReportReason,
  ConsentPurpose,
  CrowdLevel,
  NoticeKind,
  Repository,
  SosCategory,
} from '../db/repository';
import { envFlags } from '../flags';
import { istPeriods } from '../http/istTime';
import { handlePartners, PARTNER_PATHS } from './partners';
import type { KeyFetcher } from '../security/googleIdToken';
import { memoryRateLimiter, type RateLimiter } from '../security/rateLimit';
import type { SosResponder } from '../sos/responder';
import {
  clearedSessionCookie,
  readCookie,
  readSessionToken,
  SESSION_COOKIE,
} from '../security/session';

/**
 * Pilgrim-owned and intake routes, version 1. Reserved prefix `/api/v1/` (ADR 0012 section 7).
 *
 *   GET    /api/v1/me                  signed-in person and their consent history
 *   DELETE /api/v1/me                  erase everything held for the person, clear the cookie
 *   GET    /api/v1/me/consents         consent history
 *   POST   /api/v1/me/consents         record a grant or withdrawal (append-only)
 *   GET    /api/v1/groups              groups the person belongs to           [flag FLAG_GROUPS]
 *   POST   /api/v1/groups              create a group (optional name), code   [flag FLAG_GROUPS]
 *   POST   /api/v1/groups/join         join with a code                       [flag FLAG_GROUPS]
 *   POST   /api/v1/groups/{id}/invite  owner gets the group's current code     [flag FLAG_GROUPS]
 *   POST   /api/v1/groups/{id}/newcode owner replaces the code; old one stops  [flag FLAG_GROUPS]
 *   POST   /api/v1/groups/{id}/leave   leave a group                          [flag FLAG_GROUPS]
 *   POST   /api/v1/groups/{id}/remove  owner removes a member by handle       [flag FLAG_GROUPS]
 *   GET    /api/v1/groups/{id}/removed  owner lists the people removed (handle, first name) [flag FLAG_GROUPS]
 *   POST   /api/v1/groups/{id}/allow    owner lets a removed person back in by handle      [flag FLAG_GROUPS]
 *   POST   /api/v1/groups/{id}/transfer  owner hands ownership to another member [flag FLAG_GROUPS]
 *   POST   /api/v1/groups/{id}/rename  owner changes the (required, unique) name [flag FLAG_GROUPS]
 *   GET    /api/v1/groups/{id}/members everyone in the group: handle, role, first name [FLAG_GROUPS]
 *   GET    /api/v1/groups/{id}/live    WebSocket to the in-memory live room   [+ FLAG_GROUP_LOCATION]
 *   GET    /api/v1/rooms               the room the person is in, and open rooms [+ FLAG_CHAT_ROOMS]
 *   POST   /api/v1/rooms/join          join a room by theme and anchor (ADR 0025)  [+ FLAG_CHAT_ROOMS]
 *   POST   /api/v1/rooms/leave         leave the room                              [+ FLAG_CHAT_ROOMS]
 *   GET    /api/v1/groups/{id}/notices ready-made messages to the group     [+ FLAG_GROUP_MESSAGES]
 *   POST   /api/v1/groups/{id}/notices send one of them (ADR 0023)          [+ FLAG_GROUP_MESSAGES]
 *   POST   /api/v1/ping                count one app open or install         [flag FLAG_METRICS]
 *   /api/v1/partners/...               priests and volunteers (ADR 0019)      [flag FLAG_PARTNERS]
 *   POST   /api/v1/sos                 SOS intake, no sign-in, no location    [flag FLAG_SOS]
 *                                      and alerts the responder (src/sos/responder.ts)
 *   GET    /api/v1/crowd               latest crowd level per ghat, public    [flag FLAG_CROWD]
 *   POST   /api/v1/crowd               report a level, bearer token only      [flag FLAG_CROWD]
 *
 * Everything fails closed: a flag that is not exactly `enabled` answers 404; a missing database or
 * session secret answers 503 and never pretends to have stored or sent anything. Ownership comes from
 * the signed session. No coordinates or free text are accepted or stored; the only person name kept is
 * a group member's first name, taken from the signed session (never from the request). Errors use the fixed
 * envelope with reviewed constant messages that never echo input.
 */
export const V1_PREFIX = '/api/v1/';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;
const MAX_BODY_BYTES = 2048;
const GROUP_MIN_LIFETIME_SECONDS = 14 * 24 * 60 * 60;
/** A week after the Pushkaralu (26 June to 7 July 2027, OQ-004): midnight IST starting 15 July. */
const GROUP_EVENT_END_SECONDS = Date.parse('2027-07-15T00:00:00+05:30') / 1000;
/** Groups last until just after the event, and never less than 14 days. */
export function groupExpirySeconds(now: number): number {
  return Math.max(now + GROUP_MIN_LIFETIME_SECONDS, GROUP_EVENT_END_SECONDS);
}
/** Joins allowed on one code, counting people who leave and rejoin; the leader can replace it. */
const INVITE_USES = 50;
const GROUP_ID = /^[a-z2-7]{26}$/;
const GROUP_ACTION =
  /^\/groups\/[a-z2-7]{26}\/(invite|leave|live|remove|removed|allow|members|rename|newcode|transfer|notices|request|requests|decide)$/;
/** Longest first name kept for a member (ADR 0017, migration 0009). */
const MEMBER_NAME_MAX = 20;

/** The first word of the sign-in name, at most 20 characters, or null when there is none. */
export function memberFirstName(raw: string): string | null {
  const first = raw.normalize('NFC').trim().split(/\s+/)[0] ?? '';
  // At most 20 code points, as SQLite's length() counts them (the column's CHECK).
  let clipped = '';
  let count = 0;
  for (const char of first) {
    if (count === MEMBER_NAME_MAX) break;
    clipped += char;
    count++;
  }
  return clipped === '' ? null : clipped;
}
const MEMBER_HANDLE = /^[a-f0-9]{16}$/;
/** Group name: letters and digits in any script (with their combining marks), single spaces, 16 max. */
const GROUP_NAME = /^[\p{L}\p{M}\p{N}]+(?: [\p{L}\p{M}\p{N}]+)*$/u;
export const GROUP_NAME_MAX = 16;

/** Characters as SQLite's length() counts them (Unicode code points). */
function codePoints(text: string): number {
  let count = 0;
  for (const char of text) if (char !== '') count++;
  return count;
}

/** The cleaned group name, null for none, or undefined when it is not allowed. */
export function cleanGroupName(raw: unknown): string | null | undefined {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') return undefined;
  const name = raw.normalize('NFC').trim().replaceAll(/\s+/g, ' ');
  if (name === '') return null;
  if (codePoints(name) > GROUP_NAME_MAX || !GROUP_NAME.test(name)) return undefined;
  return name;
}
/** The browser push public key, only while phone notifications are switched on (ADR 0020). */
function pushKey(env: object, on: boolean): string | undefined {
  const key = (env as { VAPID_PUBLIC_KEY?: unknown }).VAPID_PUBLIC_KEY;
  return on && typeof key === 'string' && key !== '' ? key : undefined;
}
const REQUEST_ID = /^[A-Za-z0-9_-]{8,64}$/;
const JOIN_CODE = /^[A-HJKMNP-Z2-9]{8}$/;
/** A room share code: R and seven letters or digits (ADR 0025). */
const ROOM_CODE = /^R[A-HJKMNP-Z2-9]{7}$/;
const PURPOSES: readonly ConsentPurpose[] = [
  'sign-in',
  'group',
  'pass',
  'notifications',
  'partner',
  'rooms',
];
/** The version of the location-sharing wording the app shows; an agreement to it allows sharing. */
const GROUP_NOTICE_VERSION = 'group-1';
/** The wording a person agrees to before joining a chat room: strangers see their first name (ADR 0025). */
const ROOM_NOTICE_VERSION = 'room-2';
const SOS_CATEGORIES: readonly SosCategory[] = ['medical', 'lost', 'crowd', 'other'];
const LOCALES = ['te', 'en', 'hi'] as const;
const CROWD_LEVELS: readonly CrowdLevel[] = ['low', 'moderate', 'high'];
const GHAT_ID = /^[a-z0-9][a-z0-9/-]{0,63}$/;
/** A reading older than this is not shown: the app reports "No data" rather than a stale level. */
export const CROWD_STALE_AFTER_SECONDS = 30 * 60;

const MESSAGES = {
  INVALID_REQUEST: 'The request is not valid.',
  NOT_SIGNED_IN: 'Sign in is required.',
  FORBIDDEN: 'The request is not allowed.',
  UNAUTHORIZED: 'A valid reporting token is required.',
  NOT_FOUND: 'Not found.',
  METHOD_NOT_ALLOWED: 'Method not allowed.',
  UNSUPPORTED_MEDIA_TYPE: 'Send JSON.',
  TOO_LARGE: 'The request is too large.',
  RATE_LIMITED: 'Too many requests. Try again shortly.',
  UNAVAILABLE: 'The service is not available.',
  INVALID_CODE: 'The code is not valid or has expired.',
  REMOVED: 'The group owner removed you from this group.',
  ALREADY_MEMBER: 'Already a member.',
  QUERY_TOO_SHORT: 'Type at least 3 letters of the group name.',
  ALREADY_IN_GROUP: 'Already in a group. Leave it first.',
  ALREADY_IN_ROOM: 'Already in a room. Leave it first.',
  AGREEMENT_REQUIRED: 'Agree to the room notice first.',
  ROOM_FULL: 'That room is full.',
  CHAT_LOCKED: 'Chat is paused for this account.',
  MESSAGE_NOT_ALLOWED: 'That message cannot be posted.',
  NOT_IN_ROOM: 'Join a room first.',
  GROUP_FULL: 'The group is full.',
  INVALID_NAME: 'Use up to 16 letters or digits.',
  NAME_REQUIRED: 'Enter a group name.',
  NAME_TAKEN: 'That group name is already taken.',
} as const;
type ErrorCode = keyof typeof MESSAGES;

function fail(code: ErrorCode, status: number, extra: Record<string, string> = {}): Response {
  return Response.json(
    { error: { code, message: MESSAGES[code] } },
    { status, headers: { ...NO_STORE, ...extra } },
  );
}

function ok(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: NO_STORE });
}

export interface V1Deps {
  readonly env: object;
  readonly repo: Repository | undefined;
  readonly sessionSecret: string | undefined;
  /** Bearer token allowed to report crowd levels. Unset means reporting is unavailable (503). */
  readonly crowdIngestToken?: string | undefined;
  /** The live-room Durable Object namespace (ADR 0017). Absent means live sharing is unavailable. */
  readonly groupLocation?: DurableObjectNamespace | undefined;
  /** Google sign-in settings, used only to re-verify a partner applicant (ADR 0019). */
  readonly googleClientId?: string | undefined;
  readonly googleKeys?: KeyFetcher | undefined;
  readonly sosLimiter?: RateLimiter;
  /** Delivers each SOS to the responder set for this environment. Absent means SOS is refused (503). */
  readonly sosResponder?: SosResponder | undefined;
  readonly limiter?: RateLimiter;
  readonly nowSeconds?: () => number;
}

const defaultSosLimiter = memoryRateLimiter(10, 60);
const defaultLimiter = memoryRateLimiter(60, 60);

function sameOrigin(request: Request): boolean {
  return request.headers.get('Origin') === new URL(request.url).origin;
}

const iso = (seconds: number): string => new Date(seconds * 1000).toISOString();

async function readJsonObject(request: Request): Promise<Record<string, unknown> | Response> {
  if (!(request.headers.get('Content-Type') ?? '').toLowerCase().startsWith('application/json')) {
    return fail('UNSUPPORTED_MEDIA_TYPE', 415);
  }
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return fail('TOO_LARGE', 413);
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return fail('INVALID_REQUEST', 400);
    }
    return value as Record<string, unknown>;
  } catch {
    return fail('INVALID_REQUEST', 400);
  }
}

/** True when the object has exactly these keys (unknown fields are rejected, ADR 0012 section 7). */
function hasOnlyKeys(body: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(body);
  return actual.length === keys.length && keys.every((k) => actual.includes(k));
}

interface Signed {
  readonly subjectRef: string;
  readonly name: string;
}

async function requireSession(
  request: Request,
  deps: V1Deps,
  repo: Repository,
  now: number,
): Promise<Signed | Response> {
  const secret = deps.sessionSecret;
  const token = readCookie(request.headers.get('Cookie'), SESSION_COOKIE);
  if (secret === undefined || secret === '' || token === null) return fail('NOT_SIGNED_IN', 401);
  const session = await readSessionToken(token, secret, now);
  if (session?.sid === undefined) return fail('NOT_SIGNED_IN', 401);
  const active = await repo.isSessionActive(await sha256Hex(session.sid), session.id, iso(now));
  if (!active) return fail('NOT_SIGNED_IN', 401);
  return { subjectRef: session.id, name: session.name };
}

/** Counts one app open or install. Nothing about the person or device is kept (ADR 0018). */
async function ping(request: Request, repo: Repository, now: number): Promise<Response> {
  if (request.method !== 'POST') return fail('METHOD_NOT_ALLOWED', 405, { Allow: 'POST' });
  if (!sameOrigin(request)) return fail('FORBIDDEN', 403);
  const body = await readJsonObject(request);
  if (body instanceof Response) return body;
  const { event, locale } = body;
  if (
    !hasOnlyKeys(body, ['event', 'locale']) ||
    (event !== 'open' && event !== 'install') ||
    typeof locale !== 'string' ||
    !(LOCALES as readonly string[]).includes(locale)
  ) {
    return fail('INVALID_REQUEST', 400);
  }
  await repo.countMetric(istPeriods(now), event, locale as 'te' | 'en' | 'hi');
  return new Response(null, { status: 204, headers: NO_STORE });
}

async function sos(
  request: Request,
  repo: Repository,
  now: number,
  responder: SosResponder,
): Promise<Response> {
  if (request.method !== 'POST') return fail('METHOD_NOT_ALLOWED', 405, { Allow: 'POST' });
  const body = await readJsonObject(request);
  if (body instanceof Response) return body;
  if (!hasOnlyKeys(body, ['requestId', 'category'])) return fail('INVALID_REQUEST', 400);
  const { requestId, category } = body;
  if (typeof requestId !== 'string' || !REQUEST_ID.test(requestId)) {
    return fail('INVALID_REQUEST', 400);
  }
  if (typeof category !== 'string' || !SOS_CATEGORIES.includes(category as SosCategory)) {
    return fail('INVALID_REQUEST', 400);
  }
  const result = await repo.insertSos({
    requestHash: await sha256Hex(`sos.v1|${requestId}`),
    category: category as SosCategory,
    createdAt: iso(now),
  });
  // A retry with the same request id alerts again under the same reference, so a first attempt that
  // did not get through is not lost; the receiver can tell the two apart by the reference.
  const staffNotified = await responder({
    reference: result.id,
    category: category as SosCategory,
    createdAt: iso(now),
    reminder: false,
  });
  // "received" plus whether the responder's system accepted the alert is all this route can honestly
  // say. Nobody has acknowledged it yet: the page must not show "help is coming" from this reply.
  // Unacknowledged reports are sent again by the 15-minute cron (ADR 0015 escalation).
  return ok({ status: 'received', reference: result.id, staffNotified }, 202);
}

/** Equal-length comparison that does not stop at the first different character. */
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function crowd(
  request: Request,
  deps: V1Deps,
  repo: Repository,
  now: number,
): Promise<Response> {
  if (request.method === 'GET') {
    const since = iso(now - CROWD_STALE_AFTER_SECONDS);
    const readings = await repo.listCrowdReadings(since);
    return ok({
      staleAfterSeconds: CROWD_STALE_AFTER_SECONDS,
      ghats: Object.fromEntries(
        readings.map((r) => [r.ghatId, { level: r.level, reportedAt: r.reportedAt }]),
      ),
    });
  }
  if (request.method !== 'POST') return fail('METHOD_NOT_ALLOWED', 405, { Allow: 'GET, POST' });

  const expected = deps.crowdIngestToken;
  if (expected === undefined || expected === '') return fail('UNAVAILABLE', 503);
  const header = request.headers.get('Authorization') ?? '';
  const given = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : '';
  // Hash both sides so the comparison length never depends on the secret.
  const matches = sameText(
    await sha256Hex(`crowd.v1|${given}`),
    await sha256Hex(`crowd.v1|${expected}`),
  );
  if (!matches) return fail('UNAUTHORIZED', 401, { 'WWW-Authenticate': 'Bearer' });

  const body = await readJsonObject(request);
  if (body instanceof Response) return body;
  if (!hasOnlyKeys(body, ['ghatId', 'level'])) return fail('INVALID_REQUEST', 400);
  const { ghatId, level } = body;
  if (typeof ghatId !== 'string' || !GHAT_ID.test(ghatId)) return fail('INVALID_REQUEST', 400);
  if (typeof level !== 'string' || !CROWD_LEVELS.includes(level as CrowdLevel)) {
    return fail('INVALID_REQUEST', 400);
  }
  await repo.upsertCrowdReading({ ghatId, level: level as CrowdLevel, reportedAt: iso(now) });
  return ok({ recorded: true }, 201);
}

async function me(
  request: Request,
  deps: V1Deps,
  repo: Repository,
  now: number,
  rest: string,
): Promise<Response> {
  const signed = await requireSession(request, deps, repo, now);
  if (signed instanceof Response) return signed;

  if (rest === '') {
    if (request.method === 'GET') {
      return ok({ name: signed.name, consents: await repo.listConsent(signed.subjectRef) });
    }
    if (request.method === 'DELETE') {
      if (!sameOrigin(request)) return fail('FORBIDDEN', 403);
      const before = await repo.listGroups(signed.subjectRef, iso(now));
      const erased = await repo.eraseSubject(signed.subjectRef);
      for (const group of before) {
        await announceOwner(deps, repo, group.id);
        await kickFromRoom(deps, group.id, await memberHandle(group.id, signed.subjectRef), 'left');
      }
      const headers = new Headers(NO_STORE);
      headers.append('Set-Cookie', clearedSessionCookie());
      return Response.json({ erased }, { headers });
    }
    return fail('METHOD_NOT_ALLOWED', 405, { Allow: 'GET, DELETE' });
  }

  if (rest === '/consents') {
    if (request.method === 'GET') {
      return ok({ consents: await repo.listConsent(signed.subjectRef) });
    }
    if (request.method !== 'POST') return fail('METHOD_NOT_ALLOWED', 405, { Allow: 'GET, POST' });
    if (!sameOrigin(request)) return fail('FORBIDDEN', 403);
    const body = await readJsonObject(request);
    if (body instanceof Response) return body;
    if (!hasOnlyKeys(body, ['purposeId', 'noticeVersion', 'locale', 'decision'])) {
      return fail('INVALID_REQUEST', 400);
    }
    const { purposeId, noticeVersion, locale, decision } = body;
    if (
      typeof purposeId !== 'string' ||
      !PURPOSES.includes(purposeId as ConsentPurpose) ||
      typeof noticeVersion !== 'string' ||
      !/^[A-Za-z0-9._-]{1,40}$/.test(noticeVersion) ||
      typeof locale !== 'string' ||
      !(LOCALES as readonly string[]).includes(locale) ||
      (decision !== 'granted' && decision !== 'withdrawn')
    ) {
      return fail('INVALID_REQUEST', 400);
    }
    await repo.recordConsent(signed.subjectRef, {
      purposeId: purposeId as ConsentPurpose,
      noticeVersion,
      locale: locale as 'te' | 'en' | 'hi',
      decision,
      at: iso(now),
    });
    // Open live rooms learn of the change at once, so a withdrawal takes effect without a reconnect.
    if (purposeId === 'group' && noticeVersion === GROUP_NOTICE_VERSION) {
      const action = `consent?agreed=${decision === 'granted' ? 'yes' : 'no'}`;
      for (const group of await repo.listGroups(signed.subjectRef, iso(now))) {
        await tellRoom(deps, group.id, await memberHandle(group.id, signed.subjectRef), action);
      }
    }
    return ok({ recorded: true }, 201);
  }
  return fail('NOT_FOUND', 404);
}

/** Per-group member handle: the same person gets an unrelated handle in each group. */
export async function memberHandle(groupId: string, subjectRef: string): Promise<string> {
  return (await sha256Hex(`member.v1|${groupId}|${subjectRef}`)).slice(0, 16);
}

function roomFor(ns: DurableObjectNamespace, groupId: string): DurableObjectStub {
  return ns.get(ns.idFromName(groupId));
}

/** Tells a group's live room about a change to one member. Best effort: memory only. */
async function tellRoom(
  deps: V1Deps,
  groupId: string,
  handle: string,
  action: string,
): Promise<void> {
  const ns = deps.groupLocation;
  if (ns === undefined) return;
  try {
    await roomFor(ns, groupId).fetch(`https://room/${action}`, {
      method: 'POST',
      headers: { 'X-PM-Member': handle },
    });
  } catch {
    // The room may not exist; nothing is stored there either way.
  }
}

/** Closes a leaver's or removed member's live connections at once. */
function kickFromRoom(
  deps: V1Deps,
  groupId: string,
  handle: string,
  reason: 'left' | 'removed',
): Promise<void> {
  return tellRoom(deps, groupId, handle, `kick?reason=${reason}`);
}

/** Labels the group's owner in its live room, after ownership may have passed to someone else. */
async function announceOwner(deps: V1Deps, repo: Repository, groupId: string): Promise<void> {
  const owner = await repo.ownerOf(groupId);
  if (owner !== null) {
    await tellRoom(deps, groupId, await memberHandle(groupId, owner), 'owner');
  }
}

/** True when the person's latest location-sharing record for the current wording is a grant. */
async function agreedToShare(repo: Repository, subjectRef: string): Promise<boolean> {
  const records = await repo.listConsent(subjectRef);
  const latest = records
    .filter((r) => r.purposeId === 'group' && r.noticeVersion === GROUP_NOTICE_VERSION)
    .at(-1);
  return latest?.decision === 'granted';
}

/** Opens the WebSocket to the group's live room after sign-in and membership checks (ADR 0017). */
async function live(
  request: Request,
  deps: V1Deps,
  repo: Repository,
  now: number,
  signed: Signed,
  groupId: string,
): Promise<Response> {
  if (request.method !== 'GET') return fail('METHOD_NOT_ALLOWED', 405, { Allow: 'GET' });
  if (!envFlags(deps.env).isEnabled('group-location')) return fail('NOT_FOUND', 404);
  if ((request.headers.get('Upgrade') ?? '').toLowerCase() !== 'websocket') {
    return fail('INVALID_REQUEST', 426, { Upgrade: 'websocket' });
  }
  if (!sameOrigin(request)) return fail('FORBIDDEN', 403);
  // Not a member, or the group is closed or gone: the same answer, so ids cannot be probed.
  const role = await repo.memberRole(signed.subjectRef, groupId, iso(now));
  if (role === null) return fail('NOT_FOUND', 404);
  const ns = deps.groupLocation;
  if (ns === undefined) return fail('UNAVAILABLE', 503);
  // A fresh request: nothing the client sent is forwarded except the upgrade itself.
  return roomFor(ns, groupId).fetch('https://room/live', {
    headers: {
      Upgrade: 'websocket',
      'X-PM-Member': await memberHandle(groupId, signed.subjectRef),
      'X-PM-Name': signed.name,
      'X-PM-Role': role,
      'X-PM-Agreed': (await agreedToShare(repo, signed.subjectRef)) ? 'yes' : 'no',
    },
  });
}

/** The owner removes a member, named by their per-group handle as shown in the live room. */
async function removeMember(
  request: Request,
  deps: V1Deps,
  repo: Repository,
  now: number,
  signed: Signed,
  groupId: string,
): Promise<Response> {
  const body = await readJsonObject(request);
  if (body instanceof Response) return body;
  const handle = body['member'];
  if (!hasOnlyKeys(body, ['member']) || typeof handle !== 'string' || !MEMBER_HANDLE.test(handle)) {
    return fail('INVALID_REQUEST', 400);
  }
  // Not the owner, the group is closed or gone, or no such member: the same answer every time.
  const refs = await repo.listMembersForOwner(signed.subjectRef, groupId, iso(now));
  if (refs === null) return fail('NOT_FOUND', 404);
  let target: string | undefined;
  for (const ref of refs) {
    if ((await memberHandle(groupId, ref)) === handle) target = ref;
  }
  if (target === undefined || !(await repo.removeMember(groupId, target, iso(now)))) {
    return fail('NOT_FOUND', 404);
  }
  await kickFromRoom(deps, groupId, handle, 'removed');
  return new Response(null, { status: 204, headers: NO_STORE });
}

/** The people the owner removed, by per-group handle and first name. Owner only. */
async function removedPeople(
  request: Request,
  repo: Repository,
  now: number,
  signed: Signed,
  groupId: string,
): Promise<Response> {
  if (request.method !== 'GET') return fail('METHOD_NOT_ALLOWED', 405, { Allow: 'GET' });
  // Not the owner, or the group is closed or gone: the same answer, so ids cannot be probed.
  const rows = await repo.listRemoved(signed.subjectRef, groupId, iso(now));
  if (rows === null) return fail('NOT_FOUND', 404);
  return ok({
    removed: await Promise.all(
      rows.map(async (row) => ({
        id: await memberHandle(groupId, row.subjectRef),
        name: row.name ?? '',
      })),
    ),
  });
}

/** The owner lifts the block on a removed person, named by their per-group handle. */
async function allowBack(
  request: Request,
  repo: Repository,
  now: number,
  signed: Signed,
  groupId: string,
): Promise<Response> {
  const body = await readJsonObject(request);
  if (body instanceof Response) return body;
  const handle = body['member'];
  if (!hasOnlyKeys(body, ['member']) || typeof handle !== 'string' || !MEMBER_HANDLE.test(handle)) {
    return fail('INVALID_REQUEST', 400);
  }
  // Not the owner, the group is closed or gone, or nobody removed by that handle: the same answer.
  const rows = await repo.listRemoved(signed.subjectRef, groupId, iso(now));
  if (rows === null) return fail('NOT_FOUND', 404);
  let target: string | undefined;
  for (const row of rows) {
    if ((await memberHandle(groupId, row.subjectRef)) === handle) target = row.subjectRef;
  }
  if (target === undefined || !(await repo.allowBack(groupId, target))) {
    return fail('NOT_FOUND', 404);
  }
  return new Response(null, { status: 204, headers: NO_STORE });
}

/** Pending requests to join, for the owner only. */
async function joinRequests(
  request: Request,
  repo: Repository,
  now: number,
  signed: Signed,
  groupId: string,
): Promise<Response> {
  if (request.method !== 'GET') return fail('METHOD_NOT_ALLOWED', 405, { Allow: 'GET' });
  const rows = await repo.listJoinRequests(signed.subjectRef, groupId, iso(now));
  if (rows === null) return fail('NOT_FOUND', 404);
  return ok({
    requests: await Promise.all(
      rows.map(async (row) => ({
        id: await memberHandle(groupId, row.subjectRef),
        name: row.name ?? '',
      })),
    ),
  });
}

/** The owner approves or declines one request, named by its per-group handle. */
async function decideRequest(
  request: Request,
  repo: Repository,
  now: number,
  signed: Signed,
  groupId: string,
): Promise<Response> {
  const body = await readJsonObject(request);
  if (body instanceof Response) return body;
  const handle = body['member'];
  const approve = body['approve'];
  if (
    !hasOnlyKeys(body, ['member', 'approve']) ||
    typeof handle !== 'string' ||
    !MEMBER_HANDLE.test(handle) ||
    typeof approve !== 'boolean'
  ) {
    return fail('INVALID_REQUEST', 400);
  }
  const rows = await repo.listJoinRequests(signed.subjectRef, groupId, iso(now));
  if (rows === null) return fail('NOT_FOUND', 404);
  let target: string | undefined;
  for (const row of rows) {
    if ((await memberHandle(groupId, row.subjectRef)) === handle) target = row.subjectRef;
  }
  if (target === undefined) return fail('NOT_FOUND', 404);
  // One group per person: someone who joined another group meanwhile cannot be approved here.
  if (approve && (await repo.listGroups(target, iso(now))).some((g) => g.state === 'active')) {
    await repo.decideJoinRequest(groupId, target, false, iso(now));
    return fail('ALREADY_IN_GROUP', 409);
  }
  const result = await repo.decideJoinRequest(groupId, target, approve, iso(now));
  if (result === 'full') return fail('GROUP_FULL', 409);
  if (result === 'not_found') return fail('NOT_FOUND', 404);
  return new Response(null, { status: 204, headers: NO_STORE });
}

/** The owner hands ownership to another member, named by their per-group handle. */
async function transferOwner(
  request: Request,
  deps: V1Deps,
  repo: Repository,
  now: number,
  signed: Signed,
  groupId: string,
): Promise<Response> {
  const body = await readJsonObject(request);
  if (body instanceof Response) return body;
  const handle = body['member'];
  if (!hasOnlyKeys(body, ['member']) || typeof handle !== 'string' || !MEMBER_HANDLE.test(handle)) {
    return fail('INVALID_REQUEST', 400);
  }
  // Not the owner, the group is closed or gone, or no such member: the same answer every time.
  const refs = await repo.listMembersForOwner(signed.subjectRef, groupId, iso(now));
  if (refs === null) return fail('NOT_FOUND', 404);
  let target: string | undefined;
  for (const ref of refs) {
    if ((await memberHandle(groupId, ref)) === handle) target = ref;
  }
  if (
    target === undefined ||
    !(await repo.transferOwner(groupId, signed.subjectRef, target, iso(now)))
  ) {
    return fail('NOT_FOUND', 404);
  }
  await announceOwner(deps, repo, groupId);
  return new Response(null, { status: 204, headers: NO_STORE });
}

/**
 * Everyone in the group, for its members only: per-group handle, role and first name. Never the
 * pseudonym, email or anything about position; who is online comes from the live room.
 */
async function members(
  request: Request,
  repo: Repository,
  now: number,
  signed: Signed,
  groupId: string,
): Promise<Response> {
  if (request.method !== 'GET') return fail('METHOD_NOT_ALLOWED', 405, { Allow: 'GET' });
  // Not a member, or the group is closed or gone: the same answer, so ids cannot be probed.
  const rows = await repo.listMembers(signed.subjectRef, groupId, iso(now));
  if (rows === null) return fail('NOT_FOUND', 404);
  return ok({
    members: await Promise.all(
      rows.map(async (row) => ({
        id: await memberHandle(groupId, row.subjectRef),
        name: row.name ?? '',
        role: row.role,
        you: row.subjectRef === signed.subjectRef,
      })),
    ),
  });
}

const NOTICE_KINDS: readonly NoticeKind[] = ['safe', 'where', 'wait', 'meet', 'lost'];
/** A message is gone a day after it is sent, and one person waits this long between two. */
export const NOTICE_LIFETIME_SECONDS = 24 * 60 * 60;
export const NOTICE_QUIET_SECONDS = 30;
/** Only a published ghat may be named, so the field cannot carry typed text. */
const PUBLISHED_GHATS: ReadonlySet<string> = new Set<string>(
  PUBLISHED_CONTENT.ghats.dataset.items.map((item) => String(item.id)),
);

/** Ready-made messages between members (ADR 0023): no typed text, no position. */
async function notices(
  request: Request,
  repo: Repository,
  now: number,
  signed: Signed,
  groupId: string,
): Promise<Response> {
  if (request.method === 'GET') {
    // Not a member, or the group is closed or gone: the same answer, so ids cannot be probed.
    const rows = await repo.listNotices(signed.subjectRef, groupId, iso(now));
    if (rows === null) return fail('NOT_FOUND', 404);
    return ok({
      notices: rows.map((row) => ({
        id: row.id,
        kind: row.kind,
        ghatId: row.ghatId,
        from: row.name ?? '',
        you: row.subjectRef === signed.subjectRef,
        at: row.createdAt,
      })),
    });
  }
  if (request.method !== 'POST') return fail('METHOD_NOT_ALLOWED', 405, { Allow: 'GET, POST' });
  if (!sameOrigin(request)) return fail('FORBIDDEN', 403);
  const body = await readJsonObject(request);
  if (body instanceof Response) return body;
  if (!hasOnlyKeys(body, ['kind', 'ghatId'])) return fail('INVALID_REQUEST', 400);
  const { kind, ghatId } = body;
  if (typeof kind !== 'string' || !NOTICE_KINDS.includes(kind as NoticeKind)) {
    return fail('INVALID_REQUEST', 400);
  }
  // "Meet" needs a ghat, "lost" may name one, the others carry none.
  const named = typeof ghatId === 'string' && PUBLISHED_GHATS.has(ghatId);
  const allowed = kind === 'meet' ? named : ghatId === null || (kind === 'lost' && named);
  if (!allowed) return fail('INVALID_REQUEST', 400);
  const result = await repo.addNotice({
    groupId,
    subjectRef: signed.subjectRef,
    kind: kind as NoticeKind,
    ghatId: named ? ghatId : null,
    nowIso: iso(now),
    expiresIso: iso(now + NOTICE_LIFETIME_SECONDS),
    quietSinceIso: iso(now - NOTICE_QUIET_SECONDS),
    hourAgoIso: iso(now - 60 * 60),
  });
  if (result === 'none') return fail('NOT_FOUND', 404);
  if (result === 'limit') {
    return fail('RATE_LIMITED', 429, { 'Retry-After': String(NOTICE_QUIET_SECONDS) });
  }
  return ok({ sent: true }, 201);
}

/** Rooms (ADR 0025): the directory and the one-room rule. A room is named from fixed keys only. */
async function rooms(
  request: Request,
  repo: Repository,
  now: number,
  signed: Signed,
  rest: string,
  options: { readonly chat: boolean; readonly env: object },
): Promise<Response> {
  if (rest === '/messages' || rest === '/report') {
    return await roomChat(request, repo, now, signed, rest, options.env);
  }
  if (rest === '') {
    if (request.method !== 'GET') return fail('METHOD_NOT_ALLOWED', 405, { Allow: 'GET' });
    const theme = new URL(request.url).searchParams.get('theme');
    if (theme !== null && !(ROOM_THEMES as readonly string[]).includes(theme)) {
      return fail('INVALID_REQUEST', 400);
    }
    const [mine, list] = await Promise.all([
      repo.myRoom(signed.subjectRef, iso(now)),
      repo.listRooms(iso(now), theme as RoomTheme | null),
    ]);
    return ok({ capacity: ROOM_CAPACITY, chat: options.chat, mine, rooms: list });
  }
  if (request.method !== 'POST') return fail('METHOD_NOT_ALLOWED', 405, { Allow: 'POST' });
  if (!sameOrigin(request)) return fail('FORBIDDEN', 403);
  if (rest === '/leave') {
    if (!(await repo.leaveRoom(signed.subjectRef))) return fail('NOT_FOUND', 404);
    return new Response(null, { status: 204, headers: NO_STORE });
  }
  // rest === '/join'
  if (options.chat && (await repo.chatLocked(signed.subjectRef, iso(now)))) {
    return fail('CHAT_LOCKED', 403);
  }
  const body = await readJsonObject(request);
  if (body instanceof Response) return body;
  // Strangers will see the first name, so the person must have agreed to exactly that wording.
  const agreed = async (): Promise<boolean> => {
    const records = await repo.listConsent(signed.subjectRef);
    const latest = records
      .filter((r) => r.purposeId === 'rooms' && r.noticeVersion === ROOM_NOTICE_VERSION)
      .at(-1);
    return latest?.decision === 'granted';
  };
  const shared = {
    subjectRef: signed.subjectRef,
    displayName: memberFirstName(signed.name),
    nowIso: iso(now),
    expiresIso: iso(now + ROOM_MEMBERSHIP_SECONDS),
  };
  if (hasOnlyKeys(body, ['code'])) {
    // Joining the room a friend or family member shared (ADR 0025). Unknown and malformed codes get
    // the same answer, so codes cannot be probed.
    const code =
      typeof body['code'] === 'string' ? body['code'].toUpperCase().replaceAll(/[\s-]/g, '') : '';
    if (!ROOM_CODE.test(code)) return fail('INVALID_CODE', 400);
    if (!(await agreed())) return fail('AGREEMENT_REQUIRED', 403);
    const byCode = await repo.joinRoomByCode({ ...shared, code });
    if (byCode.status === 'unknown') return fail('INVALID_CODE', 400);
    if (byCode.status === 'full') return fail('ROOM_FULL', 409);
    if (byCode.status === 'already') return fail('ALREADY_IN_ROOM', 409);
    return ok({ room: byCode.room }, 201);
  }
  if (!hasOnlyKeys(body, ['theme', 'anchorKind', 'anchorId'])) return fail('INVALID_REQUEST', 400);
  const { theme, anchorKind, anchorId } = body;
  if (
    typeof theme !== 'string' ||
    !(ROOM_THEMES as readonly string[]).includes(theme) ||
    typeof anchorKind !== 'string' ||
    !(ROOM_ANCHOR_KINDS as readonly string[]).includes(anchorKind) ||
    typeof anchorId !== 'string'
  ) {
    return fail('INVALID_REQUEST', 400);
  }
  const known =
    anchorKind === 'event'
      ? anchorId === ROOM_EVENT_ID
      : anchorKind === 'ghat'
        ? PUBLISHED_GHATS.has(anchorId)
        : ROOM_PLACES.includes(anchorId);
  if (!known) return fail('INVALID_REQUEST', 400);
  if (!(await agreed())) return fail('AGREEMENT_REQUIRED', 403);
  const result = await repo.joinRoom({
    ...shared,
    theme: theme as RoomTheme,
    anchorKind: anchorKind as RoomAnchorKind,
    anchorId,
  });
  if (result.status === 'already') return fail('ALREADY_IN_ROOM', 409);
  return ok({ room: result.room }, 201);
}

const CHAT_REASONS = ['abuse', 'vulgar', 'spam', 'other'] as const;
const WHO = /^[a-f0-9]{12}$/;
const SINCE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
const THIRTY_DAYS = 30 * 86_400;

/** A short code for a person inside one room. It cannot be turned back into who they are. */
async function whoOf(roomId: string, subjectRef: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`room-who.v1|${roomId}|${subjectRef}`),
  );
  return Array.from(new Uint8Array(digest).slice(0, 6), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
}

/** When a message is deleted: the owner's date (event end plus about a month) or 30 days after posting. */
function chatPurgeIso(env: object, now: number): string {
  const set = (env as { ROOM_MESSAGES_PURGE_AT?: unknown }).ROOM_MESSAGES_PURGE_AT;
  if (typeof set === 'string') {
    const at = Date.parse(set);
    // Never sooner than a day from now (a mistyped past date must not wipe the evidence at once),
    // and never later than a year.
    if (Number.isFinite(at) && at > (now + 86_400) * 1000 && at < (now + 365 * 86_400) * 1000) {
      return new Date(at).toISOString();
    }
  }
  return iso(now + THIRTY_DAYS);
}

/** Typed chat inside a room (ADR 0025 amendment): read, send, report. */
async function roomChat(
  request: Request,
  repo: Repository,
  now: number,
  signed: Signed,
  rest: '/messages' | '/report',
  env: object,
): Promise<Response> {
  const nowIso = iso(now);
  if (rest === '/messages' && request.method === 'GET') {
    const seat = await repo.roomSeat(signed.subjectRef, nowIso);
    if (seat === null) return fail('NOT_IN_ROOM', 409);
    const since = new URL(request.url).searchParams.get('since');
    if (since !== null && !SINCE.test(since)) return fail('INVALID_REQUEST', 400);
    const [members, messages] = await Promise.all([
      repo.roomMembers(seat.roomId, nowIso),
      repo.listMessages({ roomId: seat.roomId, nowIso, sinceIso: since }),
    ]);
    const me = await whoOf(seat.roomId, signed.subjectRef);
    const named = await Promise.all(
      messages.map(async (m) => ({
        id: m.id,
        who: await whoOf(seat.roomId, m.senderRef),
        name: m.name,
        text: m.text,
        at: m.at,
        reply: m.reply,
      })),
    );
    return ok({
      me,
      members: await Promise.all(
        members.map(async (m) => ({ who: await whoOf(seat.roomId, m.ref), name: m.name })),
      ),
      messages: named,
    });
  }
  if (request.method !== 'POST') {
    return fail('METHOD_NOT_ALLOWED', 405, { Allow: rest === '/messages' ? 'GET, POST' : 'POST' });
  }
  if (!sameOrigin(request)) return fail('FORBIDDEN', 403);
  if (await repo.chatLocked(signed.subjectRef, nowIso)) return fail('CHAT_LOCKED', 403);
  const body = await readJsonObject(request);
  if (body instanceof Response) return body;
  const agreed = (await repo.listConsent(signed.subjectRef))
    .filter((r) => r.purposeId === 'rooms' && r.noticeVersion === ROOM_NOTICE_VERSION)
    .at(-1);
  if (agreed?.decision !== 'granted') return fail('AGREEMENT_REQUIRED', 403);

  if (rest === '/messages') {
    if (!hasOnlyKeys(body, ['text']) && !hasOnlyKeys(body, ['text', 'replyTo'])) {
      return fail('INVALID_REQUEST', 400);
    }
    const checked = checkChatText(body['text']);
    if (!checked.ok) return fail('MESSAGE_NOT_ALLOWED', 400);
    const replyTo = body['replyTo'];
    if (replyTo !== undefined && (typeof replyTo !== 'string' || !/^[a-z2-7]{26}$/.test(replyTo))) {
      return fail('INVALID_REQUEST', 400);
    }
    const posted = await repo.postMessage({
      subjectRef: signed.subjectRef,
      text: checked.text,
      replyTo: replyTo ?? null,
      nowIso,
      purgeIso: chatPurgeIso(env, now),
    });
    if (posted.status === 'not-member') return fail('NOT_IN_ROOM', 409);
    if (posted.status === 'slow') return fail('RATE_LIMITED', 429, { 'Retry-After': '3' });
    if (posted.status === 'limit') return fail('RATE_LIMITED', 429, { 'Retry-After': '3600' });
    if (posted.status === 'bad-reply') return fail('INVALID_REQUEST', 400);
    const roomId = (await repo.roomSeat(signed.subjectRef, nowIso))?.roomId ?? '';
    const m = posted.message;
    return ok(
      {
        message: {
          id: m.id,
          who: await whoOf(roomId, m.senderRef),
          name: m.name,
          text: m.text,
          at: m.at,
          reply: m.reply,
        },
      },
      201,
    );
  }

  // rest === '/report'
  if (!hasOnlyKeys(body, ['who', 'reason'])) return fail('INVALID_REQUEST', 400);
  const { who, reason } = body;
  if (
    typeof who !== 'string' ||
    !WHO.test(who) ||
    typeof reason !== 'string' ||
    !(CHAT_REASONS as readonly string[]).includes(reason)
  ) {
    return fail('INVALID_REQUEST', 400);
  }
  const seat = await repo.roomSeat(signed.subjectRef, nowIso);
  if (seat === null) return fail('NOT_IN_ROOM', 409);
  let targetRef: string | null = null;
  for (const member of await repo.roomMembers(seat.roomId, nowIso)) {
    if ((await whoOf(seat.roomId, member.ref)) === who) targetRef = member.ref;
  }
  if (targetRef === null) return fail('INVALID_REQUEST', 400);
  const outcome = await repo.reportMember({
    reporterRef: signed.subjectRef,
    targetRef,
    reason: reason as ChatReportReason,
    nowIso,
    purgeIso: chatPurgeIso(env, now),
  });
  if (outcome.status === 'invalid') return fail('INVALID_REQUEST', 400);
  if (outcome.status === 'limit') return fail('RATE_LIMITED', 429, { 'Retry-After': '3600' });
  // The reporter is told only that it was received, never how many reports the person has.
  return ok({ status: outcome.status === 'duplicate' ? 'duplicate' : 'received' }, 201);
}

async function groups(
  request: Request,
  deps: V1Deps,
  repo: Repository,
  now: number,
  rest: string,
): Promise<Response> {
  const signed = await requireSession(request, deps, repo, now);
  if (signed instanceof Response) return signed;

  const secret = deps.sessionSecret ?? '';
  /** The group's permanent code, made acceptable to the join route if it is not yet. */
  const codeFor = async (groupId: string, expiresIso: string, version: number): Promise<string> => {
    const code = await groupJoinCode(secret, groupId, version);
    await repo.ensureInvitation(
      groupId,
      await sha256Hex(`join.v1|${code}`),
      expiresIso,
      INVITE_USES,
    );
    return code;
  };

  const firstName = memberFirstName(signed.name);
  /** One active group per person: a second one would only be spam (owner decision 2026-12-09). */
  const inActiveGroup = async (): Promise<boolean> =>
    (await repo.listGroups(signed.subjectRef, iso(now))).some((g) => g.state === 'active');

  if (rest === '') {
    if (request.method === 'GET') {
      const list = await repo.listGroups(signed.subjectRef, iso(now));
      const withCodes = await Promise.all(
        list.map(async (group) => {
          const { codeVersion, ...shown } = group;
          if (group.state !== 'active') return shown;
          // Keeps the person's first name current for the member list (and fills it for older groups).
          await repo.setMemberName(group.id, signed.subjectRef, firstName);
          return { ...shown, joinCode: await codeFor(group.id, group.expiresAt, codeVersion) };
        }),
      );
      return ok({ groups: withCodes });
    }
    if (request.method !== 'POST') return fail('METHOD_NOT_ALLOWED', 405, { Allow: 'GET, POST' });
    if (!sameOrigin(request)) return fail('FORBIDDEN', 403);
    const body = await readJsonObject(request);
    if (body instanceof Response) return body;
    const keys = Object.keys(body);
    if (keys.length > 1 || (keys.length === 1 && keys[0] !== 'name')) {
      return fail('INVALID_REQUEST', 400);
    }
    const name = cleanGroupName(body['name']);
    if (name === undefined) return fail('INVALID_NAME', 400);
    // A group needs a name (owner decision 2026-11-28), and no two active groups share one.
    if (name === null) return fail('NAME_REQUIRED', 400);
    if (await inActiveGroup()) return fail('ALREADY_IN_GROUP', 409);
    if (await repo.groupNameTaken(name)) return fail('NAME_TAKEN', 409);
    const id = randomId();
    const code = await groupJoinCode(secret, id);
    const expires = iso(groupExpirySeconds(now));
    try {
      await repo.createGroup(
        id,
        signed.subjectRef,
        name,
        iso(now),
        expires,
        await sha256Hex(`join.v1|${code}`),
        expires,
        INVITE_USES,
      );
    } catch (error) {
      // Two people choosing the same name at the same moment: the unique index refuses the second.
      if (await repo.groupNameTaken(name)) return fail('NAME_TAKEN', 409);
      throw error;
    }
    await repo.setMemberName(id, signed.subjectRef, firstName);
    return ok({ id, joinCode: code }, 201);
  }

  if (rest === '/find') {
    if (request.method !== 'GET') return fail('METHOD_NOT_ALLOWED', 405, { Allow: 'GET' });
    // Name or group id only: there is no search by mobile number, and none of the searcher's data is kept.
    const q = (new URL(request.url).searchParams.get('q') ?? '').trim().slice(0, 40);
    if (!GROUP_ID.test(q.toLowerCase()) && Array.from(q).length < 3)
      return fail('QUERY_TOO_SHORT', 400);
    return ok({ groups: await repo.findGroups(signed.subjectRef, q, iso(now)) });
  }

  if (rest === '/join') {
    if (request.method !== 'POST') return fail('METHOD_NOT_ALLOWED', 405, { Allow: 'POST' });
    if (!sameOrigin(request)) return fail('FORBIDDEN', 403);
    const body = await readJsonObject(request);
    if (body instanceof Response) return body;
    if (!hasOnlyKeys(body, ['code']) || typeof body['code'] !== 'string') {
      return fail('INVALID_REQUEST', 400);
    }
    const code = body['code'].toUpperCase().replaceAll(/[\s-]/g, '');
    if (!JOIN_CODE.test(code)) return fail('INVALID_CODE', 400);
    if (await inActiveGroup()) return fail('ALREADY_IN_GROUP', 409);
    const result = await repo.joinWithCode(
      signed.subjectRef,
      await sha256Hex(`join.v1|${code}`),
      iso(now),
    );
    if (result.ok) {
      await repo.setMemberName(result.groupId, signed.subjectRef, firstName);
      return ok({ id: result.groupId });
    }
    if (result.reason === 'already_member') return fail('ALREADY_MEMBER', 409);
    if (result.reason === 'full') return fail('GROUP_FULL', 409);
    if (result.reason === 'removed') return fail('REMOVED', 403);
    return fail('INVALID_CODE', 400);
  }

  const match =
    /^\/([a-z2-7]{26})\/(invite|leave|live|remove|removed|allow|members|rename|newcode|transfer|notices|request|requests|decide)$/.exec(
      rest,
    );
  if (match !== null) {
    const id = match[1] ?? '';
    if (!GROUP_ID.test(id)) return fail('NOT_FOUND', 404);
    if (match[2] === 'live') return live(request, deps, repo, now, signed, id);
    if (match[2] === 'members') return members(request, repo, now, signed, id);
    if (match[2] === 'removed') return removedPeople(request, repo, now, signed, id);
    if (match[2] === 'notices') return notices(request, repo, now, signed, id);
    if (match[2] === 'requests') return joinRequests(request, repo, now, signed, id);
    if (request.method !== 'POST') return fail('METHOD_NOT_ALLOWED', 405, { Allow: 'POST' });
    if (!sameOrigin(request)) return fail('FORBIDDEN', 403);
    if (match[2] === 'leave') {
      if (!(await repo.leaveGroup(signed.subjectRef, id))) return fail('NOT_FOUND', 404);
      // The new owner is labelled first, so the others see it as the leaver drops out.
      await announceOwner(deps, repo, id);
      await kickFromRoom(deps, id, await memberHandle(id, signed.subjectRef), 'left');
      return new Response(null, { status: 204, headers: NO_STORE });
    }
    if (match[2] === 'newcode') {
      const version = await repo.replaceInvitation(signed.subjectRef, id, iso(now));
      if (version === null) return fail('NOT_FOUND', 404);
      const group = (await repo.listGroups(signed.subjectRef, iso(now))).find((g) => g.id === id);
      if (group === undefined) return fail('NOT_FOUND', 404);
      return ok({ joinCode: await codeFor(id, group.expiresAt, version) }, 201);
    }
    if (match[2] === 'remove') return removeMember(request, deps, repo, now, signed, id);
    if (match[2] === 'transfer') return transferOwner(request, deps, repo, now, signed, id);
    if (match[2] === 'allow') return allowBack(request, repo, now, signed, id);
    if (match[2] === 'decide') return decideRequest(request, repo, now, signed, id);
    if (match[2] === 'request') {
      if (await inActiveGroup()) return fail('ALREADY_IN_GROUP', 409);
      const sent = await repo.requestJoin(id, signed.subjectRef, firstName, iso(now));
      if (sent === 'not_found') return fail('NOT_FOUND', 404);
      if (sent === 'already_member') return fail('ALREADY_MEMBER', 409);
      if (sent === 'full') return fail('GROUP_FULL', 409);
      if (sent === 'removed') return fail('REMOVED', 403);
      return new Response(null, { status: 204, headers: NO_STORE });
    }
    if (match[2] === 'rename') {
      // Only the owner of an active group may rename it; anyone else gets the same answer as a wrong id.
      const body = await readJsonObject(request);
      if (body instanceof Response) return body;
      if (!hasOnlyKeys(body, ['name'])) return fail('INVALID_REQUEST', 400);
      const name = cleanGroupName(body['name']);
      if (name === undefined) return fail('INVALID_NAME', 400);
      if (name === null) return fail('NAME_REQUIRED', 400);
      const owned = await repo.listGroups(signed.subjectRef, iso(now));
      if (!owned.some((g) => g.id === id && g.role === 'owner' && g.state === 'active')) {
        return fail('NOT_FOUND', 404);
      }
      if (await repo.groupNameTaken(name, id)) return fail('NAME_TAKEN', 409);
      try {
        if (!(await repo.renameGroup(id, name))) return fail('NOT_FOUND', 404);
      } catch (error) {
        if (await repo.groupNameTaken(name, id)) return fail('NAME_TAKEN', 409);
        throw error;
      }
      return new Response(null, { status: 204, headers: NO_STORE });
    }
    // The group keeps one code; the owner just gets it again. Not the owner, or the group is closed
    // or gone: the same answer, so ids cannot be probed.
    const groups = await repo.listGroups(signed.subjectRef, iso(now));
    const mine = groups.find((g) => g.id === id && g.role === 'owner' && g.state === 'active');
    if (mine === undefined) return fail('NOT_FOUND', 404);
    return ok({ joinCode: await codeFor(id, mine.expiresAt, mine.codeVersion) }, 201);
  }
  return fail('NOT_FOUND', 404);
}

export async function handleV1(request: Request, deps: V1Deps): Promise<Response> {
  const { pathname } = new URL(request.url);
  const path = pathname.slice(V1_PREFIX.length - 1); // keeps the leading slash
  const flags = envFlags(deps.env);
  const now = (deps.nowSeconds ?? (() => Math.floor(Date.now() / 1000)))();

  const isSos = path === '/sos';
  const isPing = path === '/ping';
  const isCrowd = path === '/crowd';
  const isGroups = path === '/groups' || path.startsWith('/groups/');
  const isRooms =
    path === '/rooms' ||
    path === '/rooms/join' ||
    path === '/rooms/leave' ||
    path === '/rooms/messages' ||
    path === '/rooms/report';
  const isPartners = PARTNER_PATHS.includes(path);
  const isMe = path === '/me' || path === '/me/consents';
  // Unknown paths are 404 before any flag, limiter, database or session is consulted.
  const knownGroups =
    path === '/groups' ||
    path === '/groups/join' ||
    path === '/groups/find' ||
    GROUP_ACTION.test(path);
  if (
    !isSos &&
    !isPing &&
    !isCrowd &&
    !isMe &&
    !isPartners &&
    !isRooms &&
    !(isGroups && knownGroups)
  ) {
    return fail('NOT_FOUND', 404);
  }
  if (isPing && !flags.isEnabled('metrics')) return fail('NOT_FOUND', 404);
  if (isSos && !flags.isEnabled('sos')) return fail('NOT_FOUND', 404);
  // Switched on but nobody set to receive it: refuse rather than store a report that alerts no one.
  const responder = deps.sosResponder;
  if (isSos && responder === undefined) return fail('UNAVAILABLE', 503);
  if (isGroups && !flags.isEnabled('groups')) return fail('NOT_FOUND', 404);
  if (isCrowd && !flags.isEnabled('crowd')) return fail('NOT_FOUND', 404);
  if (isGroups && path.endsWith('/notices') && !flags.isEnabled('group-messages')) {
    return fail('NOT_FOUND', 404);
  }
  if (isRooms && !(flags.isEnabled('groups') && flags.isEnabled('chat-rooms'))) {
    return fail('NOT_FOUND', 404);
  }
  // Typed chat has its own switch, so it can be stopped without closing the room directory.
  if (
    isRooms &&
    (path === '/rooms/messages' || path === '/rooms/report') &&
    !flags.isEnabled('chat-messages')
  ) {
    return fail('NOT_FOUND', 404);
  }
  if (isPartners && !flags.isEnabled('partners')) return fail('NOT_FOUND', 404);

  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const limiter = isSos ? (deps.sosLimiter ?? defaultSosLimiter) : (deps.limiter ?? defaultLimiter);
  if (!(await limiter.allow(`${isSos ? 'sos' : 'v1'}|${ip}`, now))) {
    return fail('RATE_LIMITED', 429, { 'Retry-After': '60' });
  }

  // Without a database nothing can be stored, so say so. Never answer as if it were saved.
  const repo = deps.repo;
  if (repo === undefined) return fail('UNAVAILABLE', 503);
  try {
    if (isSos && responder !== undefined) return await sos(request, repo, now, responder);
    if (isPing) return await ping(request, repo, now);
    if (isCrowd) return await crowd(request, deps, repo, now);
    if (isPartners) {
      return await handlePartners(
        {
          request,
          repo,
          now,
          sessionSecret: deps.sessionSecret,
          googleClientId: deps.googleClientId,
          googleKeys: deps.googleKeys,
          requireSession: () => requireSession(request, deps, repo, now),
          readJson: () => readJsonObject(request),
          hasOnlyKeys,
          sameOrigin: () => sameOrigin(request),
          pushPublicKey: pushKey(deps.env, flags.isEnabled('partner-push')),
          recordPushConsent: (subjectRef, locale, decision) =>
            repo.recordConsent(subjectRef, {
              purposeId: 'partner_push',
              noticeVersion: 'partner-push-1',
              locale,
              decision,
              at: iso(now),
            }),
          recordConsent: (subjectRef, locale) =>
            repo.recordConsent(subjectRef, {
              purposeId: 'partner',
              noticeVersion: 'partner-1',
              locale,
              decision: 'granted',
              at: iso(now),
            }),
        },
        path,
      );
    }
    if (isGroups) return await groups(request, deps, repo, now, path.slice('/groups'.length));
    if (isRooms) {
      const signed = await requireSession(request, deps, repo, now);
      if (signed instanceof Response) return signed;
      return await rooms(request, repo, now, signed, path.slice('/rooms'.length), {
        chat: flags.isEnabled('chat-messages'),
        env: deps.env,
      });
    }
    return await me(request, deps, repo, now, path.slice('/me'.length));
  } catch {
    return fail('UNAVAILABLE', 503);
  }
}
