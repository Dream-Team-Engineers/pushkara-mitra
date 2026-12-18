/**
 * The only module that talks to D1. Routes never contain SQL; every statement is parameterised and
 * ownership always comes from the verified session, never from an id the client supplies.
 * No coordinate or phone column exists (ADR 0004, ADR 0006). The only free text is the group name the
 * leader types (16 characters at most, ADR 0017, data inventory DI-17). Person names: a member's first
 * name from sign-in on their membership row (shown to that group only, migration 0009) and a partner
 * applicant's name and email (admins only, ADR 0019).
 */
import { randomId, roomCode } from './ids';
import type { RoomAnchorKind, RoomTheme } from '../content/roomPlaces';
import { ROOM_CAPACITY } from '../content/roomPlaces';

export type ConsentPurpose =
  'sign-in' | 'group' | 'pass' | 'notifications' | 'partner' | 'partner_push' | 'rooms';
export type SosCategory = 'medical' | 'lost' | 'crowd' | 'other';

export type CrowdLevel = 'low' | 'moderate' | 'high';

export interface CrowdReading {
  readonly ghatId: string;
  readonly level: CrowdLevel;
  readonly reportedAt: string;
}

export interface ConsentRecord {
  readonly purposeId: ConsentPurpose;
  readonly noticeVersion: string;
  readonly locale: 'te' | 'en' | 'hi';
  readonly decision: 'granted' | 'withdrawn';
  readonly at: string;
}

export interface GroupSummary {
  readonly id: string;
  readonly name: string | null;
  readonly role: 'owner' | 'member';
  readonly state: 'active' | 'closed';
  readonly expiresAt: string;
  readonly memberCount: number;
  /** How many times the leader has replaced the join code. */
  readonly codeVersion: number;
}

export interface GroupMemberRow {
  readonly subjectRef: string;
  readonly role: 'owner' | 'member';
  readonly name: string | null;
}

export type NoticeKind = 'safe' | 'where' | 'wait' | 'meet' | 'lost';

/** One ready-made group message (ADR 0023). */
export interface NoticeRow {
  readonly id: string;
  readonly subjectRef: string;
  /** The sender's first name from their membership row. */
  readonly name: string | null;
  readonly kind: NoticeKind;
  readonly ghatId: string | null;
  readonly createdAt: string;
}

/** One chat room as listed (ADR 0025). The name is built from these keys in the person's language. */
export interface RoomRow {
  readonly id: string;
  readonly theme: RoomTheme;
  readonly anchorKind: RoomAnchorKind;
  readonly anchorId: string;
  readonly seq: number;
  readonly members: number;
}

/** The person's own room: the same, plus its share code, which only members are shown. */
export interface MyRoomRow extends RoomRow {
  readonly code: string;
}

/** Most messages one group keeps, and the most one person may send in an hour (ADR 0023). */
export const MAX_GROUP_NOTICES = 50;
export const NOTICES_PER_HOUR = 20;

export type JoinResult =
  | { readonly ok: true; readonly groupId: string }
  | {
      readonly ok: false;
      readonly reason: 'invalid_code' | 'already_member' | 'full' | 'removed';
    };

/** One Explore result: a group's name and size. Never its members, code or place. */
export interface FoundGroup {
  readonly id: string;
  readonly name: string;
  readonly memberCount: number;
  /** The searching person already asked to join. */
  readonly requested: boolean;
}

/** A person the owner removed: the hidden id and the first name kept at removal, for the owner only. */
export interface RemovedRow {
  readonly subjectRef: string;
  readonly name: string | null;
}

export type PartnerRole = 'priest' | 'volunteer' | 'vendor' | 'moderator';
export type PartnerStatus = 'pending' | 'approved' | 'rejected' | 'suspended';
export type PartnerKind = 'crowd' | 'river' | 'food';

/** What the person themselves may know about their own application (never the name or email). */
export interface PartnerRecord {
  readonly role: PartnerRole;
  readonly ghatId: string | null;
  readonly status: PartnerStatus;
  readonly availableUntil: string | null;
}

export type ApplyResult = 'created' | 'exists' | 'cooldown';

export type BusinessCategory = 'pandit' | 'shop' | 'small_business' | 'misc';

/** One place or service of a business partner: fixed choices only. */
export interface BusinessListing {
  readonly id: string;
  readonly category: BusinessCategory;
  readonly service: string;
  readonly ghatId: string;
  readonly fromDate: string;
  readonly toDate: string;
}

/** What the person themselves may know about their partner registration (never the name or email). */
export interface BusinessRecord {
  readonly status: PartnerStatus;
  readonly listings: readonly BusinessListing[];
}

/** A listing as pilgrims see it: the partner's display name and fixed choices, no contact detail. */
export interface PublicBusinessListing extends BusinessListing {
  readonly name: string;
}

export interface PartnerNudge {
  readonly id: string;
  readonly kind: PartnerKind;
  readonly ghatId: string | null;
  readonly createdAt: string;
  readonly read: boolean;
}

/** A volunteer's update as pilgrims see it: no partner identity of any kind. */
export interface PublicPartnerUpdate {
  readonly kind: PartnerKind;
  readonly ghatId: string;
  readonly value: string;
  readonly reportedAt: string;
}

/** Most people one group may hold, owner included (ADR 0017). */
export const MAX_GROUP_MEMBERS = 10;

/** A person in a room, for the "who" list. The reference is for the Worker only, never sent out. */
export interface ChatMember {
  readonly ref: string;
  readonly name: string;
}

/** One message as read back (ADR 0025). `senderRef` stays inside the Worker. */
export interface ChatMessageRow {
  readonly id: string;
  readonly senderRef: string;
  readonly name: string;
  readonly text: string;
  readonly at: string;
  readonly reply: { readonly id: string; readonly name: string; readonly text: string } | null;
}

export type ChatReportReason = 'abuse' | 'vulgar' | 'spam' | 'other';

export type ChatReportOutcome =
  | { status: 'reported'; reports: number }
  | { status: 'removed'; reports: number }
  | { status: 'duplicate' }
  | { status: 'invalid' }
  | { status: 'limit' };

export type ChatPostOutcome =
  | { status: 'sent'; message: ChatMessageRow }
  | { status: 'not-member' }
  | { status: 'slow' }
  | { status: 'limit' }
  | { status: 'bad-reply' };

/** A moderation case as staff see it. */
export interface ChatCaseRow {
  readonly id: string;
  readonly targetName: string;
  readonly roomLabel: string;
  readonly reports: number;
  readonly reasons: string;
  readonly status: 'locked' | 'banned' | 'revoked';
  readonly openedAt: string;
  readonly lockUntil: string;
  readonly decidedAt: string | null;
}

type RoomRecord = {
  code?: string;
  id: string;
  theme: RoomTheme;
  anchor_kind: RoomAnchorKind;
  anchor_id: string;
  seq: number;
  members: number;
};
const toRoom = (r: RoomRecord): RoomRow => ({
  id: r.id,
  theme: r.theme,
  anchorKind: r.anchor_kind,
  anchorId: r.anchor_id,
  seq: r.seq,
  members: r.members,
});

export interface Repository {
  createSession(input: {
    idHash: string;
    subjectRef: string;
    createdAt: string;
    expiresAt: string;
  }): Promise<void>;
  isSessionActive(idHash: string, subjectRef: string, nowIso: string): Promise<boolean>;
  revokeSession(idHash: string, nowIso: string): Promise<void>;

  recordConsent(subjectRef: string, record: ConsentRecord): Promise<void>;
  listConsent(subjectRef: string): Promise<readonly ConsentRecord[]>;

  createGroup(
    id: string,
    ownerRef: string,
    name: string | null,
    nowIso: string,
    expiresIso: string,
    codeHash: string,
    inviteExpiresIso: string,
    uses: number,
  ): Promise<string>;
  /** True when an active group already uses this name (case-insensitive), other than `exceptId`. */
  groupNameTaken(name: string, exceptId?: string): Promise<boolean>;
  /** Changes an active group's name. The route has already checked the caller owns it. */
  renameGroup(groupId: string, name: string): Promise<boolean>;
  /** Makes sure the group's permanent code is accepted (older groups had random codes). */
  ensureInvitation(
    groupId: string,
    codeHash: string,
    expiresIso: string,
    uses: number,
  ): Promise<void>;
  joinWithCode(subjectRef: string, codeHash: string, nowIso: string): Promise<JoinResult>;
  leaveGroup(subjectRef: string, groupId: string): Promise<boolean>;
  /** The group owner's pseudonym, or null when the group does not exist. */
  ownerOf(groupId: string): Promise<string | null>;
  /**
   * The pseudonyms of the other (non-owner) members, only when `ownerRef` owns this active,
   * unexpired group; otherwise null. Used to match a per-group handle for removal.
   */
  listMembersForOwner(
    ownerRef: string,
    groupId: string,
    nowIso: string,
  ): Promise<readonly string[] | null>;
  /** Removes a non-owner member and blocks them from joining this group again with its code. */
  removeMember(groupId: string, subjectRef: string, nowIso: string): Promise<boolean>;
  /**
   * The people the owner removed from this active, unexpired group (newest first), only when
   * `ownerRef` owns it; otherwise null.
   */
  listRemoved(
    ownerRef: string,
    groupId: string,
    nowIso: string,
  ): Promise<readonly RemovedRow[] | null>;
  /** Lifts the block on a removed person so the group code works for them again. */
  allowBack(groupId: string, subjectRef: string): Promise<boolean>;
  /**
   * Passes ownership from `ownerRef` to another current member of this active, unexpired group.
   * One transaction, so the group always has exactly one owner. False when the caller is not the
   * owner, the target is not a plain member, or the group is closed or gone.
   */
  transferOwner(
    groupId: string,
    ownerRef: string,
    newOwnerRef: string,
    nowIso: string,
  ): Promise<boolean>;
  listGroups(subjectRef: string, nowIso: string): Promise<readonly GroupSummary[]>;
  /** Explore: active groups whose name starts with `query` (case-insensitive) or whose id is `query`. */
  findGroups(subjectRef: string, query: string, nowIso: string): Promise<readonly FoundGroup[]>;
  /** The person asks to join an active, unexpired, not-full group they are not blocked from. */
  requestJoin(
    groupId: string,
    subjectRef: string,
    name: string | null,
    nowIso: string,
  ): Promise<'sent' | 'not_found' | 'already_member' | 'full' | 'removed'>;
  /** Pending requests, only when `ownerRef` owns this active, unexpired group; otherwise null. */
  listJoinRequests(
    ownerRef: string,
    groupId: string,
    nowIso: string,
  ): Promise<readonly RemovedRow[] | null>;
  /** Owner decides: approval makes the person a member; either way the request is deleted. */
  decideJoinRequest(
    groupId: string,
    subjectRef: string,
    approve: boolean,
    nowIso: string,
  ): Promise<'ok' | 'not_found' | 'full'>;
  /**
   * Owner only: moves the group to its next code version and drops the old code. Returns the new
   * version, or null when the person does not own this active, unexpired group.
   */
  replaceInvitation(subjectRef: string, groupId: string, nowIso: string): Promise<number | null>;
  /** Keeps the member's first name (from sign-in) on their membership row, shown to the group only. */
  setMemberName(groupId: string, subjectRef: string, name: string | null): Promise<void>;
  /**
   * Everyone in this active, unexpired group (pseudonym, role, first name), only when `subjectRef`
   * is a member; otherwise null. Owner first, then by joining time.
   */
  listMembers(
    subjectRef: string,
    groupId: string,
    nowIso: string,
  ): Promise<readonly GroupMemberRow[] | null>;
  /** The person's role in this active, unexpired group, or null when they are not a member. */
  memberRole(
    subjectRef: string,
    groupId: string,
    nowIso: string,
  ): Promise<'owner' | 'member' | null>;

  /** The group's unexpired messages, newest first, only when `subjectRef` is a member; else null. */
  listNotices(
    subjectRef: string,
    groupId: string,
    nowIso: string,
  ): Promise<readonly NoticeRow[] | null>;
  /**
   * Adds a message when the sender is a member and within the limits: none since `quietSinceIso`
   * and fewer than NOTICES_PER_HOUR since `hourAgoIso`. 'none' means not a member of a live group.
   */
  addNotice(input: {
    groupId: string;
    subjectRef: string;
    kind: NoticeKind;
    ghatId: string | null;
    nowIso: string;
    expiresIso: string;
    quietSinceIso: string;
    hourAgoIso: string;
  }): Promise<'sent' | 'limit' | 'none'>;
  /** Retention: deletes every message past its end time. Returns how many. */
  purgeExpiredNotices(nowIso: string): Promise<number>;

  /** The room the person is in, or null. Expired places do not count. */
  myRoom(subjectRef: string, nowIso: string): Promise<MyRoomRow | null>;
  /** Open rooms with their member counts (ADR 0025), optionally for one theme. */
  listRooms(nowIso: string, theme: RoomTheme | null): Promise<readonly RoomRow[]>;
  /**
   * Puts the person in the lowest-numbered room for the theme and anchor that has space, making a
   * new one when all are full. 'already' means they are in a room (they must leave first).
   */
  joinRoom(input: {
    subjectRef: string;
    displayName: string | null;
    theme: RoomTheme;
    anchorKind: RoomAnchorKind;
    anchorId: string;
    nowIso: string;
    expiresIso: string;
  }): Promise<
    { status: 'joined'; room: MyRoomRow } | { status: 'already'; room: MyRoomRow | null }
  >;
  /**
   * Puts the person in the room that has this share code. 'unknown' for a code no room has,
   * 'full' when it holds 25, 'already' when they are in a room.
   */
  joinRoomByCode(input: {
    subjectRef: string;
    displayName: string | null;
    code: string;
    nowIso: string;
    expiresIso: string;
  }): Promise<
    | { status: 'joined'; room: MyRoomRow }
    | { status: 'already'; room: MyRoomRow | null }
    | { status: 'unknown' }
    | { status: 'full' }
  >;
  /** True when the person was in a room and has left it. */
  leaveRoom(subjectRef: string): Promise<boolean>;
  /** Retention: removes every place past its end time. Returns how many. */
  purgeExpiredRoomMembers(nowIso: string): Promise<number>;

  /** The person's room id and first name, or null when they are in no room. */
  roomSeat(
    subjectRef: string,
    nowIso: string,
  ): Promise<{ roomId: string; name: string; label: string } | null>;
  /** Who is in a room now. */
  roomMembers(roomId: string, nowIso: string): Promise<readonly ChatMember[]>;
  /** True while the person is locked out of rooms: a 24-hour lock or a ban (ADR 0025). */
  chatLocked(subjectRef: string, nowIso: string): Promise<boolean>;
  /** Posts a message to the person's room. Slow-mode and daily limits are enforced here. */
  postMessage(input: {
    subjectRef: string;
    text: string;
    replyTo: string | null;
    nowIso: string;
    purgeIso: string;
  }): Promise<ChatPostOutcome>;
  /** The room's messages from the last 24 hours (newest 100), after `sinceIso` when given. */
  listMessages(input: {
    roomId: string;
    nowIso: string;
    sinceIso: string | null;
  }): Promise<readonly ChatMessageRow[]>;
  /**
   * Records one person's report of another in the same room. When three different people have
   * reported the same person in the last 24 hours, that person is removed from the room and a case
   * opens for staff with a 24-hour lock.
   */
  reportMember(input: {
    reporterRef: string;
    targetRef: string;
    reason: ChatReportReason;
    nowIso: string;
    purgeIso: string;
  }): Promise<ChatReportOutcome>;
  /** Retention: deletes messages, reports and cases past their purge date. Returns how many. */
  purgeChat(nowIso: string): Promise<number>;

  /** Idempotent on the request hash: a retry returns the original id with `duplicate: true`. */
  insertSos(input: {
    requestHash: string;
    category: SosCategory;
    createdAt: string;
  }): Promise<{ id: string; duplicate: boolean }>;

  /** SOS reports still waiting for staff, created in [since, until], oldest first. */
  listUnacknowledgedSos(
    since: string,
    until: string,
    limit: number,
  ): Promise<readonly { id: string; category: SosCategory; createdAt: string }[]>;

  /** Keeps only the latest level per ghat. No history, no reporter, no location. */
  upsertCrowdReading(input: {
    ghatId: string;
    level: CrowdLevel;
    reportedAt: string;
  }): Promise<void>;
  /** Readings reported at or after `sinceIso`; older ones are not returned (the caller shows noData). */
  listCrowdReadings(sinceIso: string): Promise<readonly CrowdReading[]>;

  /** Adds one to each period's counter (ADR 0018). Counts only: no person, device or address. */
  countMetric(
    periods: readonly string[],
    metric: 'open' | 'install',
    locale: 'te' | 'en' | 'hi',
  ): Promise<void>;

  /** Partners (ADR 0019). The applicant's name and email are stored for admins only. */
  getPartner(subjectRef: string): Promise<PartnerRecord | null>;
  /**
   * A new or renewed application. A rejected person may apply again only after `cooldownBeforeIso`.
   * An approved or pending partner may ask for a different role or ghat; it waits for staff again.
   */
  applyPartner(input: {
    subjectRef: string;
    role: PartnerRole;
    ghatId: string | null;
    name: string;
    email: string;
    nowIso: string;
    cooldownBeforeIso: string;
  }): Promise<ApplyResult>;
  /** Approved partners only: switches availability on until `untilIso`, or off with null. */
  setAvailability(subjectRef: string, untilIso: string | null): Promise<boolean>;
  /** Nudges still open that apply to this partner (no ghat, or their home ghat). */
  listNudges(
    subjectRef: string,
    ghatId: string | null,
    nowIso: string,
  ): Promise<readonly PartnerNudge[]>;
  markNudgesRead(subjectRef: string, nowIso: string): Promise<void>;
  /** Phone notifications (ADR 0020). Approved partners only; the address is never returned. */
  savePartnerPush(subjectRef: string, endpoint: string, nowIso: string): Promise<boolean>;
  deletePartnerPush(subjectRef: string): Promise<void>;
  hasPartnerPush(subjectRef: string): Promise<boolean>;
  /** How many updates this partner posted since `sinceIso` (optionally for one kind and ghat). */
  countPartnerUpdates(
    subjectRef: string,
    sinceIso: string,
    only?: { kind: PartnerKind; ghatId: string },
  ): Promise<number>;
  insertPartnerUpdate(input: {
    subjectRef: string;
    kind: PartnerKind;
    ghatId: string;
    value: string;
    createdAt: string;
  }): Promise<string>;
  /** Latest unhidden update per kind and ghat from approved partners, newer than `sinceIso`. */
  listPublicPartnerUpdates(sinceIso: string): Promise<readonly PublicPartnerUpdate[]>;

  /** Business partners (migration 0014), separate from volunteers. */
  getBusiness(subjectRef: string): Promise<BusinessRecord | null>;
  applyBusiness(input: {
    subjectRef: string;
    name: string;
    email: string;
    nowIso: string;
    cooldownBeforeIso: string;
  }): Promise<ApplyResult>;
  /** Adds a listing; 'limit' when the person already has `max`, 'none' when they have no registration. */
  addBusinessListing(input: {
    subjectRef: string;
    category: BusinessCategory;
    service: string;
    ghatId: string;
    fromDate: string;
    toDate: string;
    nowIso: string;
    max: number;
  }): Promise<'created' | 'limit' | 'none'>;
  removeBusinessListing(subjectRef: string, id: string): Promise<boolean>;
  /** Listings of approved partners that have not ended by `todayDate` (YYYY-MM-DD), newest first. */
  listPublicBusiness(
    todayDate: string,
    ghatId: string | null,
  ): Promise<readonly PublicBusinessListing[]>;

  /**
   * Retention: deletes every group whose end time has passed, with its members (and their first
   * names), invitations and removal blocks. Returns how many groups were deleted.
   */
  purgeEndedGroups(nowIso: string): Promise<number>;

  /**
   * Retention (OQ-046): once `nowIso` reaches `endsAtIso`, deletes every partner row (name and email
   * included), their reads and their updates, and blanks them in the audit trail. Before that date
   * it does nothing. Returns how many partner rows were deleted.
   */
  purgePartners(nowIso: string, endsAtIso: string): Promise<number>;

  /** Erasure: removes everything held for this subject. Returns row counts. */
  eraseSubject(subjectRef: string): Promise<{ sessions: number; consents: number; groups: number }>;
}

interface Row {
  readonly [column: string]: unknown;
}

/** A group whose owner has gone passes to the member who joined first. */
const PROMOTE_NEW_OWNERS = `UPDATE membership SET role = 'owner' WHERE rowid IN (
  SELECT (SELECT m.rowid FROM membership m WHERE m.group_id = g.id
          ORDER BY m.joined_at, m.rowid LIMIT 1)
  FROM group_ g
  WHERE NOT EXISTS (SELECT 1 FROM membership o WHERE o.group_id = g.id AND o.role = 'owner'))`;

export function d1Repository(db: D1Database): Repository {
  const run = (sql: string, ...params: unknown[]) =>
    db
      .prepare(sql)
      .bind(...params)
      .run();
  const all = async <T extends Row>(sql: string, ...params: unknown[]) =>
    (
      await db
        .prepare(sql)
        .bind(...params)
        .all<T>()
    ).results;

  return {
    async createSession({ idHash, subjectRef, createdAt, expiresAt }) {
      await run(
        'INSERT INTO session (id_hash, subject_ref, created_at, expires_at) VALUES (?, ?, ?, ?)',
        idHash,
        subjectRef,
        createdAt,
        expiresAt,
      );
    },

    async isSessionActive(idHash, subjectRef, nowIso) {
      const rows = await all(
        'SELECT 1 AS ok FROM session WHERE id_hash = ? AND subject_ref = ? AND revoked_at IS NULL AND expires_at > ?',
        idHash,
        subjectRef,
        nowIso,
      );
      return rows.length === 1;
    },

    async revokeSession(idHash, nowIso) {
      await run(
        'UPDATE session SET revoked_at = ? WHERE id_hash = ? AND revoked_at IS NULL',
        nowIso,
        idHash,
      );
    },

    async recordConsent(subjectRef, r) {
      await run(
        'INSERT INTO consent_ledger (id, subject_ref, purpose_id, notice_version, locale, decision, at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        randomId(),
        subjectRef,
        r.purposeId,
        r.noticeVersion,
        r.locale,
        r.decision,
        r.at,
      );
    },

    async listConsent(subjectRef) {
      const rows = await all<{
        purpose_id: ConsentPurpose;
        notice_version: string;
        locale: 'te' | 'en' | 'hi';
        decision: 'granted' | 'withdrawn';
        at: string;
      }>(
        'SELECT purpose_id, notice_version, locale, decision, at FROM consent_ledger WHERE subject_ref = ? ORDER BY at, rowid',
        subjectRef,
      );
      return rows.map((r) => ({
        purposeId: r.purpose_id,
        noticeVersion: r.notice_version,
        locale: r.locale,
        decision: r.decision,
        at: r.at,
      }));
    },

    async createGroup(id, ownerRef, name, nowIso, expiresIso, codeHash, inviteExpiresIso, uses) {
      await db.batch([
        db
          .prepare('INSERT INTO group_ (id, name, created_at, expires_at) VALUES (?, ?, ?, ?)')
          .bind(id, name, nowIso, expiresIso),
        db
          .prepare(
            "INSERT INTO membership (group_id, subject_ref, role, joined_at) VALUES (?, ?, 'owner', ?)",
          )
          .bind(id, ownerRef, nowIso),
        db
          .prepare(
            'INSERT INTO invitation (code_hash, group_id, expires_at, uses_left) VALUES (?, ?, ?, ?)',
          )
          .bind(codeHash, id, inviteExpiresIso, uses),
      ]);
      return id;
    },

    async groupNameTaken(name, exceptId) {
      const rows = await all(
        "SELECT 1 AS ok FROM group_ WHERE state = 'active' AND lower(name) = lower(?) AND id <> ? LIMIT 1",
        name,
        exceptId ?? '',
      );
      return rows.length > 0;
    },

    async renameGroup(groupId, name) {
      const result = await run(
        "UPDATE group_ SET name = ? WHERE id = ? AND state = 'active'",
        name,
        groupId,
      );
      return result.meta.changes === 1;
    },

    async ensureInvitation(groupId, codeHash, expiresIso, uses) {
      await run(
        `INSERT OR IGNORE INTO invitation (code_hash, group_id, expires_at, uses_left)
         VALUES (?, ?, ?, ?)`,
        codeHash,
        groupId,
        expiresIso,
        uses,
      );
    },

    async joinWithCode(subjectRef, codeHash, nowIso) {
      const invites = await all<{ group_id: string }>(
        `SELECT i.group_id FROM invitation i JOIN group_ g ON g.id = i.group_id
         WHERE i.code_hash = ? AND i.revoked_at IS NULL AND i.uses_left > 0
           AND i.expires_at > ? AND g.state = 'active' AND g.expires_at > ?`,
        codeHash,
        nowIso,
        nowIso,
      );
      const groupId = invites[0]?.group_id;
      if (groupId === undefined) return { ok: false, reason: 'invalid_code' };
      const existing = await all(
        'SELECT 1 AS ok FROM membership WHERE group_id = ? AND subject_ref = ?',
        groupId,
        subjectRef,
      );
      if (existing.length > 0) return { ok: false, reason: 'already_member' };
      // Removed by the owner: told so, so the person knows to ask the owner (the code is theirs already).
      const blocked = await all(
        'SELECT 1 AS ok FROM group_block WHERE group_id = ? AND subject_ref = ?',
        groupId,
        subjectRef,
      );
      if (blocked.length > 0) return { ok: false, reason: 'removed' };
      const counted = await all<{ n: number }>(
        'SELECT COUNT(*) AS n FROM membership WHERE group_id = ?',
        groupId,
      );
      if ((counted[0]?.n ?? 0) >= MAX_GROUP_MEMBERS) return { ok: false, reason: 'full' };
      // Spend a use atomically; if another person took the last one, the update changes nothing.
      const spent = await run(
        `UPDATE invitation SET uses_left = uses_left - 1
         WHERE code_hash = ? AND uses_left > 0 AND revoked_at IS NULL AND expires_at > ?`,
        codeHash,
        nowIso,
      );
      if (spent.meta.changes !== 1) return { ok: false, reason: 'invalid_code' };
      // The limit is checked again in the insert itself, so two people joining at once cannot pass it.
      const inserted = await run(
        `INSERT OR IGNORE INTO membership (group_id, subject_ref, role, joined_at)
         SELECT ?, ?, 'member', ?
         WHERE (SELECT COUNT(*) FROM membership WHERE group_id = ?) < ?`,
        groupId,
        subjectRef,
        nowIso,
        groupId,
        MAX_GROUP_MEMBERS,
      );
      if (inserted.meta.changes !== 1) {
        await run('UPDATE invitation SET uses_left = uses_left + 1 WHERE code_hash = ?', codeHash);
        return { ok: false, reason: 'full' };
      }
      return { ok: true, groupId };
    },

    async findGroups(subjectRef, query, nowIso) {
      const escaped = query.replaceAll(/[\\%_]/g, (c) => `\\${c}`);
      const rows = await all<{ id: string; name: string; member_count: number; requested: number }>(
        `SELECT g.id, g.name,
                (SELECT COUNT(*) FROM membership x WHERE x.group_id = g.id) AS member_count,
                EXISTS (SELECT 1 FROM group_request r WHERE r.group_id = g.id AND r.subject_ref = ?) AS requested
         FROM group_ g
         WHERE g.state = 'active' AND g.expires_at > ? AND g.name IS NOT NULL
           AND (g.id = ? OR lower(g.name) LIKE lower(?) ESCAPE '\\')
         ORDER BY g.name LIMIT 10`,
        subjectRef,
        nowIso,
        query.toLowerCase(),
        `${escaped}%`,
      );
      return rows.map((r) => ({
        id: r.id,
        name: r.name,
        memberCount: r.member_count,
        requested: r.requested === 1,
      }));
    },

    async requestJoin(groupId, subjectRef, name, nowIso) {
      const live = await all(
        "SELECT 1 AS ok FROM group_ WHERE id = ? AND state = 'active' AND expires_at > ?",
        groupId,
        nowIso,
      );
      if (live.length === 0) return 'not_found';
      const member = await all(
        'SELECT 1 AS ok FROM membership WHERE group_id = ? AND subject_ref = ?',
        groupId,
        subjectRef,
      );
      if (member.length > 0) return 'already_member';
      const blocked = await all(
        'SELECT 1 AS ok FROM group_block WHERE group_id = ? AND subject_ref = ?',
        groupId,
        subjectRef,
      );
      if (blocked.length > 0) return 'removed';
      const counted = await all<{ n: number }>(
        'SELECT COUNT(*) AS n FROM membership WHERE group_id = ?',
        groupId,
      );
      if ((counted[0]?.n ?? 0) >= MAX_GROUP_MEMBERS) return 'full';
      await run(
        `INSERT OR IGNORE INTO group_request (group_id, subject_ref, requested_at, display_name)
         VALUES (?, ?, ?, ?)`,
        groupId,
        subjectRef,
        nowIso,
        name,
      );
      return 'sent';
    },

    async listJoinRequests(ownerRef, groupId, nowIso) {
      const owner = await all(
        `SELECT 1 AS ok FROM membership m JOIN group_ g ON g.id = m.group_id
         WHERE m.group_id = ? AND m.subject_ref = ? AND m.role = 'owner'
           AND g.state = 'active' AND g.expires_at > ?`,
        groupId,
        ownerRef,
        nowIso,
      );
      if (owner.length !== 1) return null;
      const rows = await all<{ subject_ref: string; display_name: string | null }>(
        `SELECT subject_ref, display_name FROM group_request WHERE group_id = ?
         ORDER BY requested_at, rowid`,
        groupId,
      );
      return rows.map((r) => ({ subjectRef: r.subject_ref, name: r.display_name }));
    },

    async decideJoinRequest(groupId, subjectRef, approve, nowIso) {
      const pending = await all(
        'SELECT 1 AS ok FROM group_request WHERE group_id = ? AND subject_ref = ?',
        groupId,
        subjectRef,
      );
      if (pending.length === 0) return 'not_found';
      if (approve) {
        const inserted = await run(
          `INSERT OR IGNORE INTO membership (group_id, subject_ref, role, joined_at, display_name)
           SELECT ?, ?, 'member', ?, display_name FROM group_request
           WHERE group_id = ? AND subject_ref = ?
             AND (SELECT COUNT(*) FROM membership WHERE group_id = ?) < ?`,
          groupId,
          subjectRef,
          nowIso,
          groupId,
          subjectRef,
          groupId,
          MAX_GROUP_MEMBERS,
        );
        if (inserted.meta.changes !== 1) return 'full';
      }
      await run(
        'DELETE FROM group_request WHERE group_id = ? AND subject_ref = ?',
        groupId,
        subjectRef,
      );
      return 'ok';
    },

    async leaveGroup(subjectRef, groupId) {
      // One transaction: the group is never left without an owner.
      // Rows are counted with RETURNING: `meta.changes` also counts the messages a trigger deletes
      // with the membership (migration 0015).
      const [result] = await db.batch([
        db
          .prepare('DELETE FROM membership WHERE group_id = ? AND subject_ref = ? RETURNING 1')
          .bind(groupId, subjectRef),
        db.prepare(PROMOTE_NEW_OWNERS),
      ]);
      if (result?.results.length !== 1) return false;
      // A group with nobody left is removed (cascade removes its invitations).
      await run(
        'DELETE FROM group_ WHERE id = ? AND NOT EXISTS (SELECT 1 FROM membership WHERE group_id = ?)',
        groupId,
        groupId,
      );
      return true;
    },

    async ownerOf(groupId) {
      const rows = await all<{ subject_ref: string }>(
        "SELECT subject_ref FROM membership WHERE group_id = ? AND role = 'owner'",
        groupId,
      );
      return rows[0]?.subject_ref ?? null;
    },

    async listMembersForOwner(ownerRef, groupId, nowIso) {
      const owner = await all(
        `SELECT 1 AS ok FROM membership m JOIN group_ g ON g.id = m.group_id
         WHERE m.group_id = ? AND m.subject_ref = ? AND m.role = 'owner'
           AND g.state = 'active' AND g.expires_at > ?`,
        groupId,
        ownerRef,
        nowIso,
      );
      if (owner.length !== 1) return null;
      const rows = await all<{ subject_ref: string }>(
        "SELECT subject_ref FROM membership WHERE group_id = ? AND role = 'member'",
        groupId,
      );
      return rows.map((r) => r.subject_ref);
    },

    async removeMember(groupId, subjectRef, nowIso) {
      // One batch: the block (with the first name, so the owner can recognise the person) is written
      // from the membership row, then the membership row goes. The code stays the same for the whole
      // group, so the removed person is blocked instead.
      const [, removed] = await db.batch([
        db
          .prepare(
            `INSERT OR REPLACE INTO group_block (group_id, subject_ref, blocked_at, display_name)
             SELECT group_id, subject_ref, ?, display_name FROM membership
             WHERE group_id = ? AND subject_ref = ? AND role = 'member'`,
          )
          .bind(nowIso, groupId, subjectRef),
        db
          .prepare(
            "DELETE FROM membership WHERE group_id = ? AND subject_ref = ? AND role = 'member' RETURNING 1",
          )
          .bind(groupId, subjectRef),
      ]);
      return removed?.results.length === 1;
    },

    async listRemoved(ownerRef, groupId, nowIso) {
      const owner = await all(
        `SELECT 1 AS ok FROM membership m JOIN group_ g ON g.id = m.group_id
         WHERE m.group_id = ? AND m.subject_ref = ? AND m.role = 'owner'
           AND g.state = 'active' AND g.expires_at > ?`,
        groupId,
        ownerRef,
        nowIso,
      );
      if (owner.length !== 1) return null;
      const rows = await all<{ subject_ref: string; display_name: string | null }>(
        `SELECT subject_ref, display_name FROM group_block WHERE group_id = ?
         ORDER BY blocked_at DESC, rowid DESC`,
        groupId,
      );
      return rows.map((r) => ({ subjectRef: r.subject_ref, name: r.display_name }));
    },

    async allowBack(groupId, subjectRef) {
      const result = await run(
        'DELETE FROM group_block WHERE group_id = ? AND subject_ref = ?',
        groupId,
        subjectRef,
      );
      return result.meta.changes === 1;
    },

    async transferOwner(groupId, ownerRef, newOwnerRef, nowIso) {
      if (ownerRef === newOwnerRef) return false;
      // Promote first (only a plain member, only while the caller is the owner of a live group),
      // then demote the caller only if that promotion happened; both run in one batch.
      const [promoted, demoted] = await db.batch([
        db
          .prepare(
            `UPDATE membership SET role = 'owner'
             WHERE group_id = ? AND subject_ref = ? AND role = 'member'
               AND EXISTS (SELECT 1 FROM membership m JOIN group_ g ON g.id = m.group_id
                           WHERE m.group_id = ? AND m.subject_ref = ? AND m.role = 'owner'
                             AND g.state = 'active' AND g.expires_at > ?)`,
          )
          .bind(groupId, newOwnerRef, groupId, ownerRef, nowIso),
        db
          .prepare(
            `UPDATE membership SET role = 'member'
             WHERE group_id = ? AND subject_ref = ? AND role = 'owner'
               AND (SELECT COUNT(*) FROM membership WHERE group_id = ? AND role = 'owner') = 2`,
          )
          .bind(groupId, ownerRef, groupId),
      ]);
      return promoted?.meta.changes === 1 && demoted?.meta.changes === 1;
    },

    async listGroups(subjectRef, nowIso) {
      const rows = await all<{
        id: string;
        name: string | null;
        role: 'owner' | 'member';
        state: 'active' | 'closed';
        expires_at: string;
        member_count: number;
        code_version: number;
      }>(
        `SELECT g.id, g.name, m.role, g.state, g.expires_at, g.code_version,
                (SELECT COUNT(*) FROM membership x WHERE x.group_id = g.id) AS member_count
         FROM membership m JOIN group_ g ON g.id = m.group_id
         WHERE m.subject_ref = ? AND g.expires_at > ? ORDER BY g.created_at, g.id`,
        subjectRef,
        nowIso,
      );
      return rows.map((r) => ({
        id: r.id,
        name: r.name,
        role: r.role,
        state: r.state,
        expiresAt: r.expires_at,
        memberCount: r.member_count,
        codeVersion: r.code_version,
      }));
    },

    async replaceInvitation(subjectRef, groupId, nowIso) {
      const rows = await all<{ code_version: number }>(
        `UPDATE group_ SET code_version = code_version + 1
         WHERE id = ? AND state = 'active' AND expires_at > ? AND EXISTS
           (SELECT 1 FROM membership WHERE group_id = group_.id AND subject_ref = ? AND role = 'owner')
         RETURNING code_version`,
        groupId,
        nowIso,
        subjectRef,
      );
      const version = rows[0]?.code_version;
      if (version === undefined) return null;
      await run('DELETE FROM invitation WHERE group_id = ?', groupId);
      return version;
    },

    async setMemberName(groupId, subjectRef, name) {
      await run(
        'UPDATE membership SET display_name = ? WHERE group_id = ? AND subject_ref = ? AND display_name IS NOT ?',
        name,
        groupId,
        subjectRef,
        name,
      );
    },

    async listMembers(subjectRef, groupId, nowIso) {
      const rows = await all<{
        subject_ref: string;
        role: 'owner' | 'member';
        display_name: string | null;
      }>(
        `SELECT m.subject_ref, m.role, m.display_name FROM membership m JOIN group_ g ON g.id = m.group_id
         WHERE m.group_id = ? AND g.state = 'active' AND g.expires_at > ?
           AND EXISTS (SELECT 1 FROM membership me WHERE me.group_id = m.group_id AND me.subject_ref = ?)
         ORDER BY CASE m.role WHEN 'owner' THEN 0 ELSE 1 END, m.joined_at, m.subject_ref`,
        groupId,
        nowIso,
        subjectRef,
      );
      if (rows.length === 0) return null;
      return rows.map((r) => ({ subjectRef: r.subject_ref, role: r.role, name: r.display_name }));
    },

    async memberRole(subjectRef, groupId, nowIso) {
      const rows = await all<{ role: 'owner' | 'member' }>(
        `SELECT m.role FROM membership m JOIN group_ g ON g.id = m.group_id
         WHERE m.group_id = ? AND m.subject_ref = ? AND g.state = 'active' AND g.expires_at > ?`,
        groupId,
        subjectRef,
        nowIso,
      );
      return rows[0]?.role ?? null;
    },

    async listNotices(subjectRef, groupId, nowIso) {
      if ((await this.memberRole(subjectRef, groupId, nowIso)) === null) return null;
      const rows = await all<{
        id: string;
        sender_ref: string;
        display_name: string | null;
        kind: NoticeKind;
        ghat_id: string | null;
        created_at: string;
      }>(
        `SELECT n.id, n.sender_ref, m.display_name, n.kind, n.ghat_id, n.created_at
         FROM group_notice n
         JOIN membership m ON m.group_id = n.group_id AND m.subject_ref = n.sender_ref
         WHERE n.group_id = ? AND n.expires_at > ?
         ORDER BY n.created_at DESC, n.rowid DESC LIMIT ?`,
        groupId,
        nowIso,
        MAX_GROUP_NOTICES,
      );
      return rows.map((r) => ({
        id: r.id,
        subjectRef: r.sender_ref,
        name: r.display_name,
        kind: r.kind,
        ghatId: r.ghat_id,
        createdAt: r.created_at,
      }));
    },

    async addNotice(input) {
      const { groupId, subjectRef, nowIso } = input;
      if ((await this.memberRole(subjectRef, groupId, nowIso)) === null) return 'none';
      // The limits are part of the insert, so two taps at once cannot both pass them.
      const id = randomId();
      await run(
        `INSERT INTO group_notice (id, group_id, sender_ref, kind, ghat_id, created_at, expires_at)
         SELECT ?, ?, ?, ?, ?, ?, ?
         WHERE NOT EXISTS (SELECT 1 FROM group_notice WHERE sender_ref = ? AND created_at > ?)
           AND (SELECT COUNT(*) FROM group_notice WHERE sender_ref = ? AND created_at > ?) < ?`,
        id,
        groupId,
        subjectRef,
        input.kind,
        input.ghatId,
        nowIso,
        input.expiresIso,
        subjectRef,
        input.quietSinceIso,
        subjectRef,
        input.hourAgoIso,
        NOTICES_PER_HOUR,
      );
      const stored = await all('SELECT 1 AS ok FROM group_notice WHERE id = ?', id);
      if (stored.length === 0) return 'limit';
      await run(
        `DELETE FROM group_notice WHERE group_id = ? AND id NOT IN
           (SELECT id FROM group_notice WHERE group_id = ?
            ORDER BY created_at DESC, rowid DESC LIMIT ?)`,
        groupId,
        groupId,
        MAX_GROUP_NOTICES,
      );
      return 'sent';
    },

    async purgeExpiredNotices(nowIso) {
      const result = await run('DELETE FROM group_notice WHERE expires_at <= ?', nowIso);
      return result.meta.changes;
    },

    async myRoom(subjectRef, nowIso) {
      const rows = await all<RoomRecord>(
        `SELECT r.id, r.code, r.theme, r.anchor_kind, r.anchor_id, r.seq,
                (SELECT COUNT(*) FROM chat_room_member c WHERE c.room_id = r.id AND c.expires_at > ?) AS members
         FROM chat_room_member m JOIN chat_room r ON r.id = m.room_id
         WHERE m.subject_ref = ? AND m.expires_at > ?`,
        nowIso,
        subjectRef,
        nowIso,
      );
      const row = rows[0];
      return row === undefined ? null : { ...toRoom(row), code: row.code ?? '' };
    },

    async listRooms(nowIso, theme) {
      const rows = await all<RoomRecord>(
        `SELECT r.id, r.theme, r.anchor_kind, r.anchor_id, r.seq,
                (SELECT COUNT(*) FROM chat_room_member c WHERE c.room_id = r.id AND c.expires_at > ?) AS members
         FROM chat_room r
         WHERE (? IS NULL OR r.theme = ?)
         ORDER BY r.theme, r.anchor_kind, r.anchor_id, r.seq LIMIT 300`,
        nowIso,
        theme,
        theme,
      );
      return rows.map(toRoom);
    },

    async joinRoom(input) {
      const { subjectRef, theme, anchorKind, anchorId, nowIso } = input;
      await run(
        'DELETE FROM chat_room_member WHERE subject_ref = ? AND expires_at <= ?',
        subjectRef,
        nowIso,
      );
      const current = await this.myRoom(subjectRef, nowIso);
      if (current !== null) return { status: 'already', room: current };
      // A few tries: another person may take the last place, or empty room may vanish, between steps.
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const open = await all<{ id: string }>(
          `SELECT r.id FROM chat_room r
           WHERE r.theme = ? AND r.anchor_kind = ? AND r.anchor_id = ?
             AND (SELECT COUNT(*) FROM chat_room_member c WHERE c.room_id = r.id) < ?
           ORDER BY r.seq LIMIT 1`,
          theme,
          anchorKind,
          anchorId,
          ROOM_CAPACITY,
        );
        let roomId = open[0]?.id;
        if (roomId === undefined) {
          roomId = randomId();
          await run(
            `INSERT OR IGNORE INTO chat_room (id, theme, anchor_kind, anchor_id, seq, code, created_at)
             SELECT ?, ?, ?, ?, COALESCE(MAX(seq), 0) + 1, ?, ? FROM chat_room
             WHERE theme = ? AND anchor_kind = ? AND anchor_id = ?`,
            roomId,
            theme,
            anchorKind,
            anchorId,
            roomCode(),
            nowIso,
            theme,
            anchorKind,
            anchorId,
          );
          const made = await all<{ id: string }>('SELECT id FROM chat_room WHERE id = ?', roomId);
          if (made.length === 0) continue;
        }
        // The cap is part of the insert, so two people taking the last place cannot both pass it.
        try {
          await run(
            `INSERT INTO chat_room_member (subject_ref, room_id, display_name, joined_at, expires_at)
             SELECT ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM chat_room_member WHERE room_id = ?) < ?`,
            subjectRef,
            roomId,
            input.displayName,
            nowIso,
            input.expiresIso,
            roomId,
            ROOM_CAPACITY,
          );
        } catch {
          continue; // the room was removed meanwhile, or this person was added by a double tap
        }
        const mine = await this.myRoom(subjectRef, nowIso);
        if (mine !== null) {
          return mine.id === roomId
            ? { status: 'joined', room: mine }
            : { status: 'already', room: mine };
        }
      }
      return { status: 'already', room: null };
    },

    async joinRoomByCode(input) {
      const { subjectRef, nowIso } = input;
      await run(
        'DELETE FROM chat_room_member WHERE subject_ref = ? AND expires_at <= ?',
        subjectRef,
        nowIso,
      );
      const current = await this.myRoom(subjectRef, nowIso);
      if (current !== null) return { status: 'already', room: current };
      const found = await all<{ id: string }>(
        'SELECT id FROM chat_room WHERE code = ?',
        input.code,
      );
      const roomId = found[0]?.id;
      if (roomId === undefined) return { status: 'unknown' };
      try {
        await run(
          `INSERT INTO chat_room_member (subject_ref, room_id, display_name, joined_at, expires_at)
           SELECT ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM chat_room_member WHERE room_id = ?) < ?`,
          subjectRef,
          roomId,
          input.displayName,
          nowIso,
          input.expiresIso,
          roomId,
          ROOM_CAPACITY,
        );
      } catch {
        return { status: 'unknown' }; // the room was removed meanwhile
      }
      const mine = await this.myRoom(subjectRef, nowIso);
      if (mine === null) return { status: 'full' };
      return mine.id === roomId
        ? { status: 'joined', room: mine }
        : { status: 'already', room: mine };
    },

    async leaveRoom(subjectRef) {
      const gone = await all<{ n: number }>(
        'DELETE FROM chat_room_member WHERE subject_ref = ? RETURNING 1 AS n',
        subjectRef,
      );
      return gone.length > 0;
    },

    async purgeExpiredRoomMembers(nowIso) {
      const result = await run('DELETE FROM chat_room_member WHERE expires_at <= ?', nowIso);
      return result.meta.changes;
    },

    async roomSeat(subjectRef, nowIso) {
      const rows = await all<{
        room_id: string;
        display_name: string | null;
        theme: string;
        anchor_kind: string;
        anchor_id: string;
        seq: number;
      }>(
        `SELECT m.room_id, m.display_name, r.theme, r.anchor_kind, r.anchor_id, r.seq
         FROM chat_room_member m JOIN chat_room r ON r.id = m.room_id
         WHERE m.subject_ref = ? AND m.expires_at > ?`,
        subjectRef,
        nowIso,
      );
      const row = rows[0];
      if (row === undefined) return null;
      return {
        roomId: row.room_id,
        name: row.display_name ?? 'Pilgrim',
        label: `${row.theme} ${row.anchor_kind}:${row.anchor_id} #${String(row.seq)}`,
      };
    },

    async roomMembers(roomId, nowIso) {
      const rows = await all<{ subject_ref: string; display_name: string | null }>(
        'SELECT subject_ref, display_name FROM chat_room_member WHERE room_id = ? AND expires_at > ? ORDER BY joined_at',
        roomId,
        nowIso,
      );
      return rows.map((r) => ({ ref: r.subject_ref, name: r.display_name ?? 'Pilgrim' }));
    },

    async chatLocked(subjectRef, nowIso) {
      const rows = await all<{ n: number }>(
        `SELECT 1 AS n FROM chat_case
         WHERE target_ref = ? AND (status = 'banned' OR (status = 'locked' AND lock_until > ?)) LIMIT 1`,
        subjectRef,
        nowIso,
      );
      return rows.length > 0;
    },

    async postMessage({ subjectRef, text, replyTo, nowIso, purgeIso }) {
      const seat = await this.roomSeat(subjectRef, nowIso);
      if (seat === null) return { status: 'not-member' };
      // Slow-mode: one message every 3 seconds; and at most 300 a day per person.
      const slowFrom = new Date(Date.parse(nowIso) - 3000).toISOString();
      const dayFrom = new Date(Date.parse(nowIso) - 86_400_000).toISOString();
      const recent = await all<{ slow: number; day: number }>(
        `SELECT SUM(created_at > ?) AS slow, COUNT(*) AS day FROM chat_message
         WHERE sender_ref = ? AND created_at > ?`,
        slowFrom,
        subjectRef,
        dayFrom,
      );
      if ((recent[0]?.slow ?? 0) > 0) return { status: 'slow' };
      if ((recent[0]?.day ?? 0) >= 300) return { status: 'limit' };
      if (replyTo !== null) {
        const target = await all<{ n: number }>(
          'SELECT 1 AS n FROM chat_message WHERE id = ? AND room_id = ?',
          replyTo,
          seat.roomId,
        );
        if (target.length === 0) return { status: 'bad-reply' };
      }
      const id = randomId();
      await run(
        `INSERT INTO chat_message (id, room_id, sender_ref, sender_name, body, reply_to, created_at, purge_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        seat.roomId,
        subjectRef,
        seat.name,
        text,
        replyTo,
        nowIso,
        purgeIso,
      );
      const sent = await this.listMessages({
        roomId: seat.roomId,
        nowIso,
        sinceIso: new Date(Date.parse(nowIso) - 1).toISOString(),
      });
      const message = sent.find((m) => m.id === id);
      if (message === undefined) throw new Error('message insert failed');
      return { status: 'sent', message };
    },

    async listMessages({ roomId, nowIso, sinceIso }) {
      const dayFrom = new Date(Date.parse(nowIso) - 86_400_000).toISOString();
      const from = sinceIso !== null && sinceIso > dayFrom ? sinceIso : dayFrom;
      const rows = await all<{
        id: string;
        sender_ref: string;
        sender_name: string;
        body: string;
        created_at: string;
        r_id: string | null;
        r_name: string | null;
        r_body: string | null;
      }>(
        `SELECT * FROM (
           SELECT m.rowid AS rid, m.id, m.sender_ref, m.sender_name, m.body, m.created_at,
                  r.id AS r_id, r.sender_name AS r_name, r.body AS r_body
           FROM chat_message m LEFT JOIN chat_message r ON r.id = m.reply_to
           WHERE m.room_id = ? AND m.created_at > ?
           ORDER BY m.created_at DESC, m.rowid DESC LIMIT 100
         ) ORDER BY created_at, rid`,
        roomId,
        from,
      );
      return rows.map((r) => ({
        id: r.id,
        senderRef: r.sender_ref,
        name: r.sender_name,
        text: r.body,
        at: r.created_at,
        reply:
          r.r_id === null || r.r_name === null || r.r_body === null
            ? null
            : { id: r.r_id, name: r.r_name, text: r.r_body.slice(0, 80) },
      }));
    },

    async reportMember({ reporterRef, targetRef, reason, nowIso, purgeIso }) {
      if (reporterRef === targetRef) return { status: 'invalid' };
      const seat = await this.roomSeat(reporterRef, nowIso);
      const targetSeat = await this.roomSeat(targetRef, nowIso);
      if (seat === null || targetSeat === null || seat.roomId !== targetSeat.roomId) {
        return { status: 'invalid' };
      }
      const dayFrom = new Date(Date.parse(nowIso) - 86_400_000).toISOString();
      const made = await all<{ n: number }>(
        'SELECT COUNT(*) AS n FROM chat_report WHERE reporter_ref = ? AND created_at > ?',
        reporterRef,
        dayFrom,
      );
      if ((made[0]?.n ?? 0) >= 10) return { status: 'limit' };
      const inserted = await run(
        `INSERT OR IGNORE INTO chat_report (id, room_id, reporter_ref, target_ref, reason, created_at, purge_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        randomId(),
        seat.roomId,
        reporterRef,
        targetRef,
        reason,
        nowIso,
        purgeIso,
      );
      if (inserted.meta.changes === 0) return { status: 'duplicate' };
      const recent = await all<{ reason: string; n: number }>(
        `SELECT reason, COUNT(*) AS n FROM chat_report
         WHERE room_id = ? AND target_ref = ? AND created_at > ? GROUP BY reason`,
        seat.roomId,
        targetRef,
        dayFrom,
      );
      const reports = recent.reduce((sum, r) => sum + r.n, 0);
      if (reports < 3) return { status: 'reported', reports };
      // Three people have reported them: out of the room, locked for 24 hours, and a case for staff.
      await run('DELETE FROM chat_room_member WHERE subject_ref = ?', targetRef);
      const open = await all<{ n: number }>(
        `SELECT 1 AS n FROM chat_case
         WHERE target_ref = ? AND (status = 'banned' OR (status = 'locked' AND lock_until > ?)) LIMIT 1`,
        targetRef,
        nowIso,
      );
      if (open.length === 0) {
        const summary = recent.map((r) => `${r.reason} ${String(r.n)}`).join(', ');
        await run(
          `INSERT INTO chat_case (id, target_ref, target_name, room_id, room_label, reports, reasons, status, opened_at, lock_until, purge_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'locked', ?, ?, ?)`,
          randomId(),
          targetRef,
          targetSeat.name,
          seat.roomId,
          seat.label,
          reports,
          summary.slice(0, 80),
          nowIso,
          new Date(Date.parse(nowIso) + 86_400_000).toISOString(),
          purgeIso,
        );
      }
      return { status: 'removed', reports };
    },

    async purgeChat(nowIso) {
      const [messages, reports, cases] = await db.batch([
        db.prepare('DELETE FROM chat_message WHERE purge_at <= ?').bind(nowIso),
        db.prepare('DELETE FROM chat_report WHERE purge_at <= ?').bind(nowIso),
        db.prepare('DELETE FROM chat_case WHERE purge_at <= ?').bind(nowIso),
      ]);
      return (
        (messages?.meta.changes ?? 0) + (reports?.meta.changes ?? 0) + (cases?.meta.changes ?? 0)
      );
    },

    async listUnacknowledgedSos(since, until, limit) {
      const rows = await all<{ id: string; category: SosCategory; created_at: string }>(
        "SELECT id, category, created_at FROM sos_request WHERE status = 'received' AND created_at >= ? AND created_at <= ? ORDER BY created_at LIMIT ?",
        since,
        until,
        limit,
      );
      return rows.map((r) => ({ id: r.id, category: r.category, createdAt: r.created_at }));
    },

    async insertSos({ requestHash, category, createdAt }) {
      const id = randomId();
      const inserted = await run(
        'INSERT OR IGNORE INTO sos_request (id, request_hash, category, created_at) VALUES (?, ?, ?, ?)',
        id,
        requestHash,
        category,
        createdAt,
      );
      if (inserted.meta.changes === 1) return { id, duplicate: false };
      const rows = await all<{ id: string }>(
        'SELECT id FROM sos_request WHERE request_hash = ?',
        requestHash,
      );
      const existing = rows[0]?.id;
      if (existing === undefined) throw new Error('sos insert failed');
      return { id: existing, duplicate: true };
    },

    async upsertCrowdReading({ ghatId, level, reportedAt }) {
      await run(
        `INSERT INTO crowd_reading (ghat_id, level, reported_at) VALUES (?, ?, ?)
         ON CONFLICT (ghat_id) DO UPDATE SET level = excluded.level, reported_at = excluded.reported_at`,
        ghatId,
        level,
        reportedAt,
      );
    },

    async listCrowdReadings(sinceIso) {
      const rows = await all<{ ghat_id: string; level: CrowdLevel; reported_at: string }>(
        'SELECT ghat_id, level, reported_at FROM crowd_reading WHERE reported_at >= ? ORDER BY ghat_id',
        sinceIso,
      );
      return rows.map((r) => ({ ghatId: r.ghat_id, level: r.level, reportedAt: r.reported_at }));
    },

    async countMetric(periods, metric, locale) {
      await db.batch(
        periods.map((period) =>
          db
            .prepare(
              `INSERT INTO daily_metric (period, metric, locale, n) VALUES (?, ?, ?, 1)
               ON CONFLICT (period, metric, locale) DO UPDATE SET n = n + 1`,
            )
            .bind(period, metric, locale),
        ),
      );
    },

    async getPartner(subjectRef) {
      const rows = await all<{
        role: PartnerRole;
        ghat_id: string | null;
        status: PartnerStatus;
        available_until: string | null;
      }>(
        'SELECT role, ghat_id, status, available_until FROM partner WHERE subject_ref = ?',
        subjectRef,
      );
      const r = rows[0];
      if (r === undefined) return null;
      return {
        role: r.role,
        ghatId: r.ghat_id,
        status: r.status,
        availableUntil: r.available_until,
      };
    },

    async applyPartner({ subjectRef, role, ghatId, name, email, nowIso, cooldownBeforeIso }) {
      const inserted = await run(
        `INSERT OR IGNORE INTO partner (subject_ref, role, ghat_id, status, name, email, applied_at)
         VALUES (?, ?, ?, 'pending', ?, ?, ?)`,
        subjectRef,
        role,
        ghatId,
        name,
        email,
        nowIso,
      );
      if (inserted.meta.changes === 1) return 'created';
      // Only a rejected person may apply again, and only after the waiting time.
      const renewed = await run(
        `UPDATE partner SET role = ?, ghat_id = ?, status = 'pending', name = ?, email = ?,
                applied_at = ?, decided_at = NULL, decided_by = NULL, available_until = NULL
         WHERE subject_ref = ? AND status = 'rejected' AND decided_at IS NOT NULL AND decided_at <= ?`,
        role,
        ghatId,
        name,
        email,
        nowIso,
        subjectRef,
        cooldownBeforeIso,
      );
      if (renewed.meta.changes === 1) return 'created';
      // An approved or waiting partner may ask for another role or ghat (owner request 2026-11-26).
      // The request waits for staff again; until then the old access stops, so a role is never
      // taken without approval.
      const changed = await run(
        `UPDATE partner SET role = ?, ghat_id = ?, status = 'pending', name = ?, email = ?,
                applied_at = ?, decided_at = NULL, decided_by = NULL, available_until = NULL
         WHERE subject_ref = ? AND status IN ('approved', 'pending')
           AND (role <> ? OR ghat_id IS NOT ?)`,
        role,
        ghatId,
        name,
        email,
        nowIso,
        subjectRef,
        role,
        ghatId,
      );
      if (changed.meta.changes === 1) return 'created';
      const rows = await all<{ status: PartnerStatus }>(
        'SELECT status FROM partner WHERE subject_ref = ?',
        subjectRef,
      );
      return rows[0]?.status === 'rejected' ? 'cooldown' : 'exists';
    },

    async setAvailability(subjectRef, untilIso) {
      const result = await run(
        "UPDATE partner SET available_until = ? WHERE subject_ref = ? AND status = 'approved'",
        untilIso,
        subjectRef,
      );
      return result.meta.changes === 1;
    },

    async listNudges(subjectRef, ghatId, nowIso) {
      const rows = await all<{
        id: string;
        kind: PartnerKind;
        ghat_id: string | null;
        created_at: string;
        is_read: number;
      }>(
        `SELECT n.id, n.kind, n.ghat_id, n.created_at,
                EXISTS (SELECT 1 FROM partner_nudge_read r WHERE r.nudge_id = n.id AND r.subject_ref = ?) AS is_read
         FROM partner_nudge n
         WHERE n.expires_at > ? AND (n.ghat_id IS NULL OR n.ghat_id = ?)
         ORDER BY n.created_at DESC, n.id`,
        subjectRef,
        nowIso,
        ghatId,
      );
      return rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        ghatId: r.ghat_id,
        createdAt: r.created_at,
        read: r.is_read === 1,
      }));
    },

    async savePartnerPush(subjectRef, endpoint, nowIso) {
      const result = await run(
        `INSERT INTO partner_push (subject_ref, endpoint, created_at)
         SELECT subject_ref, ?, ? FROM partner WHERE subject_ref = ? AND status = 'approved'
         ON CONFLICT (subject_ref) DO UPDATE SET endpoint = excluded.endpoint,
           created_at = excluded.created_at, failed_at = NULL`,
        endpoint,
        nowIso,
        subjectRef,
      );
      if (result.meta.changes !== 1) return false;
      // One phone, one partner: a browser has a single push address, so if another account on this
      // phone had it, that account no longer receives and must not show phone notifications as on.
      await run(
        'DELETE FROM partner_push WHERE endpoint = ? AND subject_ref <> ?',
        endpoint,
        subjectRef,
      );
      return true;
    },

    async deletePartnerPush(subjectRef) {
      await run('DELETE FROM partner_push WHERE subject_ref = ?', subjectRef);
    },

    async hasPartnerPush(subjectRef) {
      const rows = await all<{ n: number }>(
        'SELECT COUNT(*) AS n FROM partner_push WHERE subject_ref = ?',
        subjectRef,
      );
      return (rows[0]?.n ?? 0) > 0;
    },

    async markNudgesRead(subjectRef, nowIso) {
      await run(
        `INSERT OR IGNORE INTO partner_nudge_read (nudge_id, subject_ref)
         SELECT id, ? FROM partner_nudge WHERE expires_at > ?`,
        subjectRef,
        nowIso,
      );
    },

    async countPartnerUpdates(subjectRef, sinceIso, only) {
      const rows =
        only === undefined
          ? await all<{ n: number }>(
              'SELECT COUNT(*) AS n FROM partner_update WHERE subject_ref = ? AND created_at >= ?',
              subjectRef,
              sinceIso,
            )
          : await all<{ n: number }>(
              `SELECT COUNT(*) AS n FROM partner_update
               WHERE subject_ref = ? AND created_at >= ? AND kind = ? AND ghat_id = ?`,
              subjectRef,
              sinceIso,
              only.kind,
              only.ghatId,
            );
      return rows[0]?.n ?? 0;
    },

    async insertPartnerUpdate({ subjectRef, kind, ghatId, value, createdAt }) {
      const id = randomId();
      await run(
        `INSERT INTO partner_update (id, subject_ref, kind, ghat_id, value, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        id,
        subjectRef,
        kind,
        ghatId,
        value,
        createdAt,
      );
      return id;
    },

    async listPublicPartnerUpdates(sinceIso) {
      // Latest per kind and ghat. A hidden update is skipped, so an older visible one may show;
      // a suspended or removed partner's updates never show.
      const rows = await all<{
        kind: PartnerKind;
        ghat_id: string;
        value: string;
        created_at: string;
      }>(
        `SELECT u.kind, u.ghat_id, u.value, u.created_at
         FROM partner_update u JOIN partner p ON p.subject_ref = u.subject_ref
         WHERE u.hidden_at IS NULL AND p.status = 'approved' AND u.created_at >= ?
           AND NOT EXISTS (
             SELECT 1 FROM partner_update v JOIN partner q ON q.subject_ref = v.subject_ref
             WHERE v.kind = u.kind AND v.ghat_id = u.ghat_id AND v.hidden_at IS NULL
               AND q.status = 'approved' AND v.created_at >= ?
               AND (v.created_at > u.created_at OR (v.created_at = u.created_at AND v.id > u.id)))
         ORDER BY u.ghat_id, u.kind`,
        sinceIso,
        sinceIso,
      );
      return rows.map((r) => ({
        kind: r.kind,
        ghatId: r.ghat_id,
        value: r.value,
        reportedAt: r.created_at,
      }));
    },

    async getBusiness(subjectRef) {
      const profile = await all<{ status: PartnerStatus }>(
        'SELECT status FROM business_profile WHERE subject_ref = ?',
        subjectRef,
      );
      const p = profile[0];
      if (p === undefined) return null;
      const rows = await all<{
        id: string;
        category: BusinessCategory;
        service: string;
        ghat_id: string;
        from_date: string;
        to_date: string;
      }>(
        `SELECT id, category, service, ghat_id, from_date, to_date FROM business_listing
         WHERE subject_ref = ? ORDER BY created_at, id`,
        subjectRef,
      );
      return {
        status: p.status,
        listings: rows.map((r) => ({
          id: r.id,
          category: r.category,
          service: r.service,
          ghatId: r.ghat_id,
          fromDate: r.from_date,
          toDate: r.to_date,
        })),
      };
    },

    async applyBusiness({ subjectRef, name, email, nowIso, cooldownBeforeIso }) {
      const inserted = await run(
        `INSERT OR IGNORE INTO business_profile (subject_ref, status, name, email, applied_at)
         VALUES (?, 'pending', ?, ?, ?)`,
        subjectRef,
        name,
        email,
        nowIso,
      );
      if (inserted.meta.changes === 1) return 'created';
      const renewed = await run(
        `UPDATE business_profile SET status = 'pending', name = ?, email = ?, applied_at = ?,
                decided_at = NULL, decided_by = NULL
         WHERE subject_ref = ? AND status = 'rejected' AND decided_at IS NOT NULL AND decided_at <= ?`,
        name,
        email,
        nowIso,
        subjectRef,
        cooldownBeforeIso,
      );
      if (renewed.meta.changes === 1) return 'created';
      const rows = await all<{ status: PartnerStatus }>(
        'SELECT status FROM business_profile WHERE subject_ref = ?',
        subjectRef,
      );
      return rows[0]?.status === 'rejected' ? 'cooldown' : 'exists';
    },

    async addBusinessListing({
      subjectRef,
      category,
      service,
      ghatId,
      fromDate,
      toDate,
      nowIso,
      max,
    }) {
      const id = randomId();
      // One statement so the cap and the registration check cannot be raced.
      const result = await run(
        `INSERT INTO business_listing (id, subject_ref, category, service, ghat_id, from_date, to_date, created_at)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?
         WHERE EXISTS (SELECT 1 FROM business_profile WHERE subject_ref = ? AND status IN ('pending','approved'))
           AND (SELECT COUNT(*) FROM business_listing WHERE subject_ref = ?) < ?`,
        id,
        subjectRef,
        category,
        service,
        ghatId,
        fromDate,
        toDate,
        nowIso,
        subjectRef,
        subjectRef,
        max,
      );
      if (result.meta.changes === 1) return 'created';
      const exists = await all<{ n: number }>(
        "SELECT COUNT(*) AS n FROM business_profile WHERE subject_ref = ? AND status IN ('pending','approved')",
        subjectRef,
      );
      return (exists[0]?.n ?? 0) === 0 ? 'none' : 'limit';
    },

    async removeBusinessListing(subjectRef, id) {
      const result = await run(
        'DELETE FROM business_listing WHERE id = ? AND subject_ref = ?',
        id,
        subjectRef,
      );
      return result.meta.changes === 1;
    },

    async listPublicBusiness(todayDate, ghatId) {
      const rows = await all<{
        id: string;
        category: BusinessCategory;
        service: string;
        ghat_id: string;
        from_date: string;
        to_date: string;
        name: string | null;
      }>(
        `SELECT l.id, l.category, l.service, l.ghat_id, l.from_date, l.to_date, p.name
         FROM business_listing l JOIN business_profile p ON p.subject_ref = l.subject_ref
         WHERE p.status = 'approved' AND l.to_date >= ? AND (? IS NULL OR l.ghat_id = ?)
         ORDER BY l.from_date, l.id LIMIT 200`,
        todayDate,
        ghatId,
        ghatId,
      );
      return rows.map((r) => ({
        id: r.id,
        category: r.category,
        service: r.service,
        ghatId: r.ghat_id,
        fromDate: r.from_date,
        toDate: r.to_date,
        name: r.name ?? '',
      }));
    },

    async purgePartners(nowIso, endsAtIso) {
      if (nowIso < endsAtIso) return 0;
      const results = await db.batch([
        db.prepare(
          "UPDATE partner_audit SET target = 'removed' WHERE target IN (SELECT subject_ref FROM partner UNION SELECT subject_ref FROM business_profile)",
        ),
        db.prepare(
          'DELETE FROM partner_nudge_read WHERE subject_ref IN (SELECT subject_ref FROM partner)',
        ),
        db.prepare(
          'DELETE FROM partner_update WHERE subject_ref IN (SELECT subject_ref FROM partner)',
        ),
        db.prepare('DELETE FROM partner_push'),
        db.prepare('DELETE FROM partner'),
        db.prepare('DELETE FROM business_listing'),
        db.prepare('DELETE FROM business_profile'),
      ]);
      return results[4]?.meta.changes ?? 0;
    },

    async purgeEndedGroups(nowIso) {
      // Children are deleted explicitly so nothing depends on foreign-key cascade being enforced.
      const due = '(SELECT id FROM group_ WHERE expires_at <= ?)';
      const results = await db.batch([
        db.prepare(`DELETE FROM membership WHERE group_id IN ${due}`).bind(nowIso),
        db.prepare(`DELETE FROM invitation WHERE group_id IN ${due}`).bind(nowIso),
        db.prepare(`DELETE FROM group_block WHERE group_id IN ${due}`).bind(nowIso),
        db.prepare('DELETE FROM group_ WHERE expires_at <= ?').bind(nowIso),
        db.prepare(`DELETE FROM group_request WHERE group_id NOT IN (SELECT id FROM group_)`),
      ]);
      return results[3]?.meta.changes ?? 0;
    },

    async eraseSubject(subjectRef) {
      // The leader typed the group name: it goes with their account, even if the group continues.
      await run(
        `UPDATE group_ SET name = NULL WHERE id IN
           (SELECT group_id FROM membership WHERE subject_ref = ? AND role = 'owner')`,
        subjectRef,
      );
      const [sessions, consents, memberships] = await db.batch([
        db.prepare('DELETE FROM session WHERE subject_ref = ?').bind(subjectRef),
        db.prepare('DELETE FROM consent_ledger WHERE subject_ref = ?').bind(subjectRef),
        db.prepare('DELETE FROM membership WHERE subject_ref = ? RETURNING 1').bind(subjectRef),
        db.prepare('DELETE FROM group_block WHERE subject_ref = ?').bind(subjectRef),
        db.prepare('DELETE FROM group_request WHERE subject_ref = ?').bind(subjectRef),
        // Partner data (ADR 0019): application, name and email, reads, updates. The audit trail keeps
        // the admin's decision but loses the person.
        db.prepare('DELETE FROM partner WHERE subject_ref = ?').bind(subjectRef),
        db.prepare('DELETE FROM business_listing WHERE subject_ref = ?').bind(subjectRef),
        db.prepare('DELETE FROM business_profile WHERE subject_ref = ?').bind(subjectRef),
        db.prepare('DELETE FROM partner_nudge_read WHERE subject_ref = ?').bind(subjectRef),
        db.prepare('DELETE FROM partner_push WHERE subject_ref = ?').bind(subjectRef),
        db.prepare('DELETE FROM partner_update WHERE subject_ref = ?').bind(subjectRef),
        db.prepare("UPDATE partner_audit SET target = 'removed' WHERE target = ?").bind(subjectRef),
      ]);
      // Chat room places (ADR 0025), only where migration 0019 has been applied: a Worker deployed
      // before the migration must still be able to erase an account. The trigger removes empty rooms.
      const hasRooms = await all<{ n: number }>(
        "SELECT 1 AS n FROM sqlite_master WHERE type = 'table' AND name = 'chat_room_member'",
      );
      if (hasRooms.length > 0) {
        await run('DELETE FROM chat_room_member WHERE subject_ref = ?', subjectRef);
      }
      // Chat (migration 0020): their messages and the reports they made go. A ban or lock stays
      // because it holds only a pseudonymous reference, so erasing and signing in again cannot end it
      // (NEEDS REVIEW with counsel, OQ-088).
      const hasChat = await all<{ n: number }>(
        "SELECT 1 AS n FROM sqlite_master WHERE type = 'table' AND name = 'chat_message'",
      );
      if (hasChat.length > 0) {
        await run('DELETE FROM chat_message WHERE sender_ref = ?', subjectRef);
        await run('DELETE FROM chat_report WHERE reporter_ref = ?', subjectRef);
      }
      // Groups left with no members are removed; their invitations go with them.
      await run(
        'DELETE FROM group_ WHERE NOT EXISTS (SELECT 1 FROM membership WHERE group_id = group_.id)',
      );
      await run(PROMOTE_NEW_OWNERS);
      return {
        sessions: sessions?.meta.changes ?? 0,
        consents: consents?.meta.changes ?? 0,
        groups: memberships?.results.length ?? 0,
      };
    },
  };
}
