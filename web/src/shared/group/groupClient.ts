import { effect, signal } from '@preact/signals';
import {
  deviceLocation,
  startDeviceLocation,
  type LocationState,
} from '../location/deviceLocation';

/**
 * My Group client (ADR 0017). Talks to /api/v1/groups and to the group's live room over a WebSocket.
 *
 * Privacy rules:
 * - The device position is read from the in-memory `deviceLocation` signal and sent only while the
 *   person has switched `sharing` on, on this screen, to their own group's room. Never stored in the
 *   browser, never logged, never sent anywhere else.
 * - Members and positions received from the room live in memory and are cleared on disconnect.
 * - Sharing is on by default only for a person who already agreed (consent record, owner decision
 *   2026-11-27); the first time needs their tick and tap. Turning it off sends "stop" so the room
 *   forgets the position, and it stays off until the screen is opened again. Withdrawing the
 *   agreement ends the default: the person must tick and tap again.
 */
export interface MemberPosition {
  readonly lat: number;
  readonly lng: number;
  readonly acc: number;
  readonly ageS: number;
}

export interface LiveMember {
  readonly id: string;
  readonly name: string;
  readonly role: 'owner' | 'member';
  readonly you: boolean;
  readonly pos: MemberPosition | null;
}

export interface MyGroup {
  readonly id: string;
  readonly name: string | null;
  /** The group's one join code, the same from creation until the group ends. */
  readonly joinCode: string | null;
  readonly role: 'owner' | 'member';
  readonly memberCount: number;
  readonly expiresAt: string;
}

export type GroupLoad =
  | { readonly status: 'unavailable' }
  | { readonly status: 'signin' }
  | { readonly status: 'none' }
  | { readonly status: 'in'; readonly group: MyGroup };

/** `unavailable`: the server has live sharing switched off, so the screen says nothing and stops trying. */
export type LiveStatus = 'off' | 'connecting' | 'on' | 'lost' | 'unavailable';

const BASE = '/api/v1/groups';
const TIMEOUT_MS = 10_000;
export const SEND_INTERVAL_MS = 10_000;
const RECONNECT_MS = 5000;
const GROUP_ID = /^[a-z2-7]{26}$/;
const CODE = /^[A-HJKMNP-Z2-9]{8}$/;
const HANDLE = /^[a-f0-9]{16}$/;
export const GROUP_NOTICE_VERSION = 'group-1';

type Fetch = typeof fetch;
const defaultFetch: Fetch = (input, init) => fetch(input, init);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function send(request: Fetch, path: string, method: 'GET' | 'POST', body?: unknown) {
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

/** The person's current group, or why there is none. 404/503 mean the feature is off or not set up. */
export async function loadGroup(request: Fetch = defaultFetch): Promise<GroupLoad> {
  const response = await send(request, BASE, 'GET');
  if (response.status === 404 || response.status === 503) return { status: 'unavailable' };
  if (response.status === 401) return { status: 'signin' };
  if (response.status !== 200) throw new Error(`Groups failed: ${String(response.status)}`);
  const body: unknown = await response.json();
  const list = isRecord(body) ? body['groups'] : undefined;
  if (!Array.isArray(list)) throw new Error('Groups do not match their contract');
  const active = list.find(
    (row): row is Record<string, unknown> =>
      isRecord(row) && row['state'] === 'active' && typeof row['id'] === 'string',
  );
  if (active === undefined) return { status: 'none' };
  const { id, name, role, memberCount, expiresAt, joinCode } = active;
  if (
    (name !== null && name !== undefined && typeof name !== 'string') ||
    typeof id !== 'string' ||
    !GROUP_ID.test(id) ||
    (role !== 'owner' && role !== 'member') ||
    typeof memberCount !== 'number' ||
    typeof expiresAt !== 'string'
  ) {
    throw new Error('Groups do not match their contract');
  }
  return {
    status: 'in',
    group: {
      id,
      name: typeof name === 'string' ? name : null,
      joinCode: typeof joinCode === 'string' && CODE.test(joinCode) ? joinCode : null,
      role,
      memberCount,
      expiresAt,
    },
  };
}

/** Group names: up to 16 letters or digits (any script) and single spaces; the server checks too. */
export const GROUP_NAME_MAX = 16;
const GROUP_NAME = /^[\p{L}\p{M}\p{N}]+(?: [\p{L}\p{M}\p{N}]+)*$/u;

/** Characters as SQLite's length() counts them (Unicode code points). */
function codePoints(text: string): number {
  let count = 0;
  for (const char of text) if (char !== '') count++;
  return count;
}

/** The cleaned name, '' for none, or null when it is not allowed. */
export function cleanGroupName(raw: string): string | null {
  const name = raw.normalize('NFC').trim().replaceAll(/\s+/g, ' ');
  if (name === '') return '';
  return codePoints(name) <= GROUP_NAME_MAX && GROUP_NAME.test(name) ? name : null;
}

/**
 * Creates a group. A name is required (owner decision 2026-11-28) and must not be used by another
 * active group: 'taken' says so. The join code is shown once; the server keeps only its hash.
 */
export async function createGroup(
  name = '',
  request: Fetch = defaultFetch,
): Promise<{ id: string; joinCode: string } | 'taken' | null> {
  const clean = cleanGroupName(name);
  if (clean === null || clean === '') return null;
  const response = await send(request, BASE, 'POST', { name: clean });
  if (response.status === 409) return (await errorCode(response)) === 'NAME_TAKEN' ? 'taken' : null;
  if (response.status !== 201) return null;
  const body: unknown = await response.json();
  if (!isRecord(body)) return null;
  const { id, joinCode } = body;
  return typeof id === 'string' && typeof joinCode === 'string' && CODE.test(joinCode)
    ? { id, joinCode }
    : null;
}

export type RenameOutcome = 'ok' | 'taken' | 'invalid' | 'error';

/** The owner changes the group's name. The name stays unique among active groups. */
export async function renameGroup(
  groupId: string,
  name: string,
  request: Fetch = defaultFetch,
): Promise<RenameOutcome> {
  const clean = cleanGroupName(name);
  if (clean === null || clean === '') return 'invalid';
  const response = await send(request, `${BASE}/${groupId}/rename`, 'POST', { name: clean });
  if (response.status === 204) return 'ok';
  if (response.status === 409) return 'taken';
  if (response.status === 400) return 'invalid';
  return 'error';
}

export type JoinOutcome = 'joined' | 'invalid' | 'already' | 'full' | 'removed' | 'error';

/** The error code in the fixed error envelope, or null. */
async function errorCode(response: Response): Promise<string | null> {
  try {
    const body: unknown = await response.json();
    const error = isRecord(body) ? body['error'] : undefined;
    const code = isRecord(error) ? error['code'] : undefined;
    return typeof code === 'string' ? code : null;
  } catch {
    return null;
  }
}

export async function joinGroup(code: string, request: Fetch = defaultFetch): Promise<JoinOutcome> {
  const clean = code.toUpperCase().replaceAll(/[\s-]/g, '');
  if (!CODE.test(clean)) return 'invalid';
  const response = await send(request, `${BASE}/join`, 'POST', { code: clean });
  if (response.status === 200) return 'joined';
  if (response.status === 409) {
    return (await errorCode(response)) === 'GROUP_FULL' ? 'full' : 'already';
  }
  if (response.status === 403 && (await errorCode(response)) === 'REMOVED') return 'removed';
  if (response.status === 400) return 'invalid';
  return 'error';
}

/** A fresh join code (owner only). Null when not allowed or unavailable. */
export async function newInviteCode(
  groupId: string,
  request: Fetch = defaultFetch,
): Promise<string | null> {
  const response = await send(request, `${BASE}/${groupId}/invite`, 'POST', {});
  if (response.status !== 201) return null;
  const body: unknown = await response.json();
  const code = isRecord(body) ? body['joinCode'] : undefined;
  return typeof code === 'string' && CODE.test(code) ? code : null;
}

/** Replaces a leaked code (owner only); the old one stops working. False when it could not. */
export async function replaceJoinCode(
  groupId: string,
  request: Fetch = defaultFetch,
): Promise<boolean> {
  const response = await send(request, `${BASE}/${groupId}/newcode`, 'POST', {});
  return response.status === 201;
}

export async function leaveGroup(groupId: string, request: Fetch = defaultFetch): Promise<boolean> {
  const response = await send(request, `${BASE}/${groupId}/leave`, 'POST', {});
  return response.status === 204;
}

/** The owner removes a member, named by the handle the live room shows. True when removed. */
export async function removeMember(
  groupId: string,
  handle: string,
  request: Fetch = defaultFetch,
): Promise<boolean> {
  if (!HANDLE.test(handle)) return false;
  const response = await send(request, `${BASE}/${groupId}/remove`, 'POST', { member: handle });
  return response.status === 204;
}

/** The owner hands ownership to another member, named by the handle the live room shows. True when done. */
export async function transferOwner(
  groupId: string,
  handle: string,
  request: Fetch = defaultFetch,
): Promise<boolean> {
  if (!HANDLE.test(handle)) return false;
  const response = await send(request, `${BASE}/${groupId}/transfer`, 'POST', { member: handle });
  return response.status === 204;
}

/** One person in the group as the server lists them: no position, no online state. */
export interface RosterMember {
  readonly id: string;
  readonly name: string;
  readonly role: 'owner' | 'member';
  readonly you: boolean;
}

/** A person as the screens show them: the server's list joined with the live room. */
export interface GroupMember extends RosterMember {
  readonly online: boolean;
  readonly pos: MemberPosition | null;
}

/** Everyone in the group (members only). Null when the list cannot be had. */
export async function loadMembers(
  groupId: string,
  request: Fetch = defaultFetch,
): Promise<readonly RosterMember[] | null> {
  if (!GROUP_ID.test(groupId)) return null;
  const response = await send(request, `${BASE}/${groupId}/members`, 'GET');
  if (response.status !== 200) return null;
  const body: unknown = await response.json();
  const list = isRecord(body) ? body['members'] : undefined;
  if (!Array.isArray(list)) return null;
  const members: RosterMember[] = [];
  for (const row of list) {
    if (!isRecord(row)) return null;
    const { id, name, role, you } = row;
    if (
      typeof id !== 'string' ||
      !HANDLE.test(id) ||
      typeof name !== 'string' ||
      (role !== 'owner' && role !== 'member') ||
      typeof you !== 'boolean'
    ) {
      return null;
    }
    members.push({ id, name, role, you });
  }
  return members;
}

/** A person the owner removed, as the owner sees them: the handle and the first name kept at removal. */
export interface RemovedPerson {
  readonly id: string;
  readonly name: string;
}

/** The people the owner removed from this group (owner only). Null when not allowed or unavailable. */
export async function loadRemoved(
  groupId: string,
  request: Fetch = defaultFetch,
): Promise<readonly RemovedPerson[] | null> {
  if (!GROUP_ID.test(groupId)) return null;
  const response = await send(request, `${BASE}/${groupId}/removed`, 'GET');
  if (response.status !== 200) return null;
  const body: unknown = await response.json();
  const list = isRecord(body) ? body['removed'] : undefined;
  if (!Array.isArray(list)) return null;
  const people: RemovedPerson[] = [];
  for (const row of list) {
    if (!isRecord(row)) return null;
    const { id, name } = row;
    if (typeof id !== 'string' || !HANDLE.test(id) || typeof name !== 'string') return null;
    people.push({ id, name });
  }
  return people;
}

/** The owner lets a removed person back in, named by handle. True when done. */
export async function allowBack(
  groupId: string,
  handle: string,
  request: Fetch = defaultFetch,
): Promise<boolean> {
  if (!HANDLE.test(handle)) return false;
  const response = await send(request, `${BASE}/${groupId}/allow`, 'POST', { member: handle });
  return response.status === 204;
}

/** The people the owner removed, kept in memory while the owner's Group screen shows them. */
export const removedPeople = signal<readonly RemovedPerson[]>([]);

/** Fetches the removed list again. Keeps the last good list when the fetch fails. */
export async function refreshRemoved(groupId: string): Promise<void> {
  try {
    const list = await loadRemoved(groupId);
    if (list !== null) removedPeople.value = list;
  } catch {
    // The list is a convenience; the members list does not depend on it.
  }
}

/** One Explore result: name and size only. */
export interface FoundGroup {
  readonly id: string;
  readonly name: string;
  readonly memberCount: number;
  readonly requested: boolean;
}

export type FindOutcome = readonly FoundGroup[] | 'short' | 'error';

/** Explore: finds active groups by the start of their name, or by group id. No other search exists. */
export async function findGroups(
  query: string,
  request: Fetch = defaultFetch,
): Promise<FindOutcome> {
  const q = query.trim();
  const response = await send(request, `${BASE}/find?q=${encodeURIComponent(q)}`, 'GET');
  if (response.status === 400) return 'short';
  if (response.status !== 200) return 'error';
  const body: unknown = await response.json();
  const list = isRecord(body) ? body['groups'] : undefined;
  if (!Array.isArray(list)) return 'error';
  const found: FoundGroup[] = [];
  for (const row of list) {
    if (!isRecord(row)) return 'error';
    const { id, name, memberCount, requested } = row;
    if (
      typeof id !== 'string' ||
      !GROUP_ID.test(id) ||
      typeof name !== 'string' ||
      typeof memberCount !== 'number' ||
      typeof requested !== 'boolean'
    ) {
      return 'error';
    }
    found.push({ id, name, memberCount, requested });
  }
  return found;
}

export type RequestOutcome = 'sent' | 'in-group' | 'full' | 'removed' | 'error';

/** Asks the group's leader to let this person in. */
export async function requestToJoin(
  groupId: string,
  request: Fetch = defaultFetch,
): Promise<RequestOutcome> {
  if (!GROUP_ID.test(groupId)) return 'error';
  const response = await send(request, `${BASE}/${groupId}/request`, 'POST', {});
  if (response.status === 204) return 'sent';
  if (response.status === 403) return 'removed';
  if (response.status === 409) {
    const code = await errorCode(response);
    return code === 'GROUP_FULL' ? 'full' : 'in-group';
  }
  return 'error';
}

/** People waiting to join, as the leader sees them: the handle and the first name. */
export const joinRequests = signal<readonly RemovedPerson[]>([]);

/** The leader's pending requests (owner only). Null when not allowed or unavailable. */
export async function loadJoinRequests(
  groupId: string,
  request: Fetch = defaultFetch,
): Promise<readonly RemovedPerson[] | null> {
  if (!GROUP_ID.test(groupId)) return null;
  const response = await send(request, `${BASE}/${groupId}/requests`, 'GET');
  if (response.status !== 200) return null;
  const body: unknown = await response.json();
  const list = isRecord(body) ? body['requests'] : undefined;
  if (!Array.isArray(list)) return null;
  const people: RemovedPerson[] = [];
  for (const row of list) {
    if (!isRecord(row)) return null;
    const { id, name } = row;
    if (typeof id !== 'string' || !HANDLE.test(id) || typeof name !== 'string') return null;
    people.push({ id, name });
  }
  return people;
}

export async function refreshJoinRequests(groupId: string): Promise<void> {
  try {
    const list = await loadJoinRequests(groupId);
    if (list !== null) joinRequests.value = list;
  } catch {
    // Requests are a convenience; the members list does not depend on them.
  }
}

/** The leader approves or declines one request. True when done. */
export async function decideJoinRequest(
  groupId: string,
  handle: string,
  approve: boolean,
  request: Fetch = defaultFetch,
): Promise<boolean> {
  if (!HANDLE.test(handle)) return false;
  const response = await send(request, `${BASE}/${groupId}/decide`, 'POST', {
    member: handle,
    approve,
  });
  return response.status === 204;
}

/**
 * The server's list joined with the live room: everyone appears, online or not, with a position
 * only while they share. Someone in the room but not yet in the list (just joined) is added.
 */
export function mergeMembers(
  roster: readonly RosterMember[],
  live: readonly LiveMember[],
): readonly GroupMember[] {
  const byId = new Map(live.map((member) => [member.id, member]));
  const merged: GroupMember[] = roster.map((member) => {
    const online = byId.get(member.id);
    return {
      ...member,
      name: member.name || online?.name || '',
      online: online !== undefined,
      pos: online?.pos ?? null,
    };
  });
  const known = new Set(roster.map((member) => member.id));
  for (const member of live) {
    if (!known.has(member.id)) merged.push({ ...member, online: true });
  }
  return merged;
}

/** The members of the person's group, from the server; kept in memory while a screen shows them. */
export const roster = signal<readonly RosterMember[]>([]);

/** Fetches the member list again. Keeps the last good list when the fetch fails. */
export async function refreshRoster(groupId: string): Promise<void> {
  try {
    const list = await loadMembers(groupId);
    if (list !== null) roster.value = list;
  } catch {
    // The live room still shows who is online.
  }
}

/** True once the person agreed to share in this page load (Group or Map screen), so it is asked once. */
export const groupConsentRecorded = signal(false);

/**
 * True when the person's latest group-sharing record, for the current notice version, is a grant.
 * Sharing starts on by default only for people who already agreed (owner decision 2026-11-27).
 */
export async function loadGroupConsent(request: Fetch = defaultFetch): Promise<boolean> {
  try {
    const response = await send(request, '/api/v1/me/consents', 'GET');
    if (response.status !== 200) return false;
    const body: unknown = await response.json();
    const list = isRecord(body) ? body['consents'] : undefined;
    if (!Array.isArray(list)) return false;
    let latest: { at: string; granted: boolean } | null = null;
    for (const row of list) {
      if (
        !isRecord(row) ||
        row['purposeId'] !== 'group' ||
        row['noticeVersion'] !== GROUP_NOTICE_VERSION ||
        typeof row['at'] !== 'string'
      ) {
        continue;
      }
      if (latest === null || row['at'] >= latest.at) {
        latest = { at: row['at'], granted: row['decision'] === 'granted' };
      }
    }
    return latest?.granted === true;
  } catch {
    return false;
  }
}

/** Records the person's agreement to share their position with the group, or its withdrawal. */
export async function recordGroupConsent(
  locale: 'te' | 'en' | 'hi',
  request: Fetch = defaultFetch,
  decision: 'granted' | 'withdrawn' = 'granted',
): Promise<boolean> {
  const response = await send(request, '/api/v1/me/consents', 'POST', {
    purposeId: 'group',
    noticeVersion: GROUP_NOTICE_VERSION,
    locale,
    decision,
  });
  return response.status === 201;
}

/**
 * Withdraws the agreement: sharing stops at once, and it stays off until the person ticks and
 * switches it on again. False when the withdrawal could not be recorded.
 */
export async function withdrawGroupConsent(
  locale: 'te' | 'en' | 'hi',
  request: Fetch = defaultFetch,
): Promise<boolean> {
  stopSharing();
  if (!(await recordGroupConsent(locale, request, 'withdrawn'))) return false;
  groupConsentRecorded.value = false;
  return true;
}

/** Parses one room message. Null for anything that does not match the contract exactly. */
export function parseRoomState(raw: unknown): readonly LiveMember[] | null {
  if (typeof raw !== 'string') return null;
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(body) || body['t'] !== 'state' || !Array.isArray(body['members'])) return null;
  const members: LiveMember[] = [];
  for (const row of body['members']) {
    if (!isRecord(row)) return null;
    const { id, name, you, pos } = row;
    if (typeof id !== 'string' || typeof name !== 'string' || typeof you !== 'boolean') return null;
    const role = row['role'] === 'owner' ? 'owner' : 'member';
    if (pos === null) {
      members.push({ id, name, role, you, pos: null });
      continue;
    }
    if (!isRecord(pos)) return null;
    const { lat, lng, acc, ageS } = pos;
    if (
      typeof lat !== 'number' ||
      typeof lng !== 'number' ||
      typeof acc !== 'number' ||
      typeof ageS !== 'number'
    ) {
      return null;
    }
    members.push({ id, name, role, you, pos: { lat, lng, acc, ageS } });
  }
  return members;
}

/** The message to send for a location state, or null when there is nothing to share. */
export function positionMessage(state: LocationState): string | null {
  if (state.status !== 'on') return null;
  const { lat, lng, accuracyM } = state.position;
  return JSON.stringify({ t: 'pos', lat, lng, acc: Math.max(1, Math.round(accuracyM)) });
}

/** Straight-line distance in metres (haversine). */
export function distanceM(
  a: { readonly lat: number; readonly lng: number },
  b: { readonly lat: number; readonly lng: number },
): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

export const liveMembers = signal<readonly LiveMember[]>([]);
export const liveStatus = signal<LiveStatus>('off');
/** Why the room closed this person's connection: they left, or the owner removed them. */
export const liveEnded = signal<'left' | 'removed' | null>(null);
/**
 * Starts off, and is switched on when the screen opens only for a person who already agreed
 * (see `connectLive`). The first time, only the person's tick and tap turn it on.
 */
export const sharing = signal(false);
/** Set when the person switches sharing off on this visit, so it is not switched on again. */
let stoppedByPerson = false;

let socket: WebSocket | null = null;
let wanted: string | null = null;
let retry: ReturnType<typeof setTimeout> | null = null;
let heartbeat: ReturnType<typeof setInterval> | null = null;
let stopEffect: (() => void) | null = null;
let lastSent = 0;
let lastRosterFetch = 0;

function sendPosition(force: boolean): void {
  if (socket?.readyState !== WebSocket.OPEN || !sharing.value) return;
  const message = positionMessage(deviceLocation.value);
  if (message === null) return;
  const now = Date.now();
  if (!force && now - lastSent < SEND_INTERVAL_MS) return;
  lastSent = now;
  socket.send(message);
}

/**
 * True when the server has live sharing switched off. A plain GET of the live address answers 404
 * then, and 426 (upgrade required) when it is on; a network failure counts as not switched off.
 */
export async function liveSwitchedOff(
  groupId: string,
  request: Fetch = defaultFetch,
): Promise<boolean> {
  try {
    const response = await send(request, `${BASE}/${groupId}/live`, 'GET');
    return response.status === 404;
  } catch {
    return false;
  }
}

function scheduleRetry(groupId: string): void {
  retry = setTimeout(() => {
    retry = null;
    if (wanted !== null) open(groupId);
  }, RECONNECT_MS);
}

function open(groupId: string): void {
  liveStatus.value = 'connecting';
  const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${scheme}//${location.host}${BASE}/${groupId}/live`);
  socket = ws;
  let opened = false;
  ws.addEventListener('open', () => {
    opened = true;
    liveStatus.value = 'on';
    lastSent = 0;
    sendPosition(true);
  });
  ws.addEventListener('message', (event) => {
    const members = parseRoomState(event.data);
    if (members === null) return;
    liveMembers.value = members;
    // Somebody new is in the room, or ownership moved: fetch the member list again.
    const known = new Map(roster.value.map((member) => [member.id, member.role]));
    const now = Date.now();
    const changed = members.some((member) => known.get(member.id) !== member.role);
    if (changed && now - lastRosterFetch > 15_000) {
      lastRosterFetch = now;
      void refreshRoster(groupId);
    }
  });
  ws.addEventListener('close', (event) => {
    if (socket !== ws) return;
    socket = null;
    liveMembers.value = [];
    // 4001: this person left the group; 4002: the owner removed them. Otherwise reconnect while
    // the screen still wants it.
    if (event.code === 4001 || event.code === 4002) {
      liveEnded.value = event.code === 4002 ? 'removed' : 'left';
      wanted = null;
      sharing.value = false;
      liveStatus.value = 'off';
      return;
    }
    if (wanted === null) {
      liveStatus.value = 'off';
      return;
    }
    if (!opened) {
      // Never connected: either live sharing is switched off on the server (say nothing, stop
      // trying) or the network is down (keep trying, and say so).
      liveStatus.value = 'connecting';
      void liveSwitchedOff(groupId).then((switchedOff) => {
        if (wanted !== groupId || socket !== null) return;
        if (switchedOff) {
          liveStatus.value = 'unavailable';
          return;
        }
        liveStatus.value = 'lost';
        scheduleRetry(groupId);
      });
      return;
    }
    liveStatus.value = 'lost';
    scheduleRetry(groupId);
  });
}

/** Joins the live room while the Group screen is open. Safe to call again. */
export function connectLive(groupId: string): void {
  if (!GROUP_ID.test(groupId) || wanted === groupId) return;
  disconnectLive();
  liveEnded.value = null;
  wanted = groupId;
  stoppedByPerson = false;
  lastRosterFetch = Date.now();
  void refreshRoster(groupId);
  open(groupId);
  void shareByDefault(groupId);
  stopEffect = effect(() => {
    const on = sharing.value;
    const state = deviceLocation.value;
    if (!on || state.status !== 'on') return;
    sendPosition(false);
  });
  heartbeat = setInterval(() => {
    if (document.visibilityState === 'visible') sendPosition(true);
  }, SEND_INTERVAL_MS * 3);
}

/** Sharing is on by default for a person who already agreed; the browser still asks for the position. */
async function shareByDefault(groupId: string): Promise<void> {
  const agreed = groupConsentRecorded.value || (await loadGroupConsent());
  if (!agreed || wanted !== groupId || stoppedByPerson || sharing.value) return;
  groupConsentRecorded.value = true;
  startDeviceLocation();
  startSharing();
}

/** Turns sharing on after the person's tap and sends the position as soon as there is one. */
export function startSharing(): void {
  sharing.value = true;
  lastSent = 0;
  sendPosition(true);
}

/** Turns sharing off and tells the room to forget this person's position. */
export function stopSharing(): void {
  stoppedByPerson = true;
  sharing.value = false;
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ t: 'stop' }));
}

/** Leaves the live room: called when the screen closes. Positions are dropped on both sides. */
export function disconnectLive(): void {
  wanted = null;
  sharing.value = false;
  stopEffect?.();
  stopEffect = null;
  if (retry !== null) clearTimeout(retry);
  if (heartbeat !== null) clearInterval(heartbeat);
  retry = null;
  heartbeat = null;
  const ws = socket;
  socket = null;
  ws?.close(1000, 'closed');
  liveMembers.value = [];
  roster.value = [];
  removedPeople.value = [];
  joinRequests.value = [];
  liveStatus.value = 'off';
}
