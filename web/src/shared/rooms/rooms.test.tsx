import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ROOM_PLACES, ROOM_THEMES } from '../data/roomPlaces';
import { LOCALES, setLocale, t, type MessageKey } from '../i18n/i18n';
import {
  formatRoomCode,
  joinRoom,
  joinRoomByCode,
  leaveRoom,
  loadChat,
  loadRooms,
  recordRoomConsent,
  reportPerson,
  sendChat,
} from './roomClient';
import { anchorName, roomName, roomShareText } from './roomNames';

const ROOM = {
  id: 'r1',
  theme: 'carpool',
  anchorKind: 'place',
  anchorId: 'hyderabad',
  seq: 2,
  members: 3,
};
const answer = (status: number, body: unknown = {}) =>
  vi.fn<typeof fetch>(() => Promise.resolve(new Response(JSON.stringify(body), { status })));

afterEach(async () => {
  await setLocale('te');
});

describe('room lists', () => {
  it('keep the app list identical to the Worker list', () => {
    const source = readFileSync(
      join(import.meta.dirname, '..', '..', '..', '..', 'src', 'content', 'roomPlaces.ts'),
      'utf8',
    );
    const places = [
      ...(/ROOM_PLACES: readonly string\[\] = \[([^\]]*)\]/.exec(source)?.[1] ?? '').matchAll(
        /'([^']+)'/g,
      ),
    ].map((m) => m[1]);
    expect(places).toEqual([...ROOM_PLACES]);
    const themes = [
      ...(/ROOM_THEMES = \[([^\]]*)\]/.exec(source)?.[1] ?? '').matchAll(/'([^']+)'/g),
    ].map((m) => m[1]);
    expect(themes).toEqual([...ROOM_THEMES]);
  });
});

describe('room client', () => {
  it('reads the directory and the person’s own room with its code', async () => {
    const directory = await loadRooms(
      answer(200, { capacity: 25, mine: { ...ROOM, code: 'R7K4X9QM' }, rooms: [ROOM] }),
    );
    expect(typeof directory === 'object' && directory?.mine?.code).toBe('R7K4X9QM');
    expect(typeof directory === 'object' && directory?.rooms.length).toBe(1);
  });

  it('says rooms are unavailable rather than empty when the answer is wrong', async () => {
    expect(await loadRooms(answer(404))).toBeNull();
    expect(await loadRooms(answer(401))).toBe('signin');
    expect(
      await loadRooms(
        answer(200, { capacity: 25, mine: null, rooms: [{ ...ROOM, theme: 'chat' }] }),
      ),
    ).toBeNull();
    expect(
      await loadRooms(answer(200, { capacity: 25, mine: { ...ROOM, code: 'bad' }, rooms: [] })),
    ).toBeNull();
    expect(await loadRooms(() => Promise.reject(new Error('offline')))).toBeNull();
  });

  it('sends only fixed keys when joining, and only the code when joining by code', async () => {
    const request = answer(201, { room: { ...ROOM, code: 'R7K4X9QM' } });
    const joined = await joinRoom('carpool', 'place', 'hyderabad', request);
    expect(joined.status).toBe('joined');
    expect(JSON.parse(request.mock.calls[0]?.[1]?.body as string)).toEqual({
      theme: 'carpool',
      anchorKind: 'place',
      anchorId: 'hyderabad',
    });
    const byCode = answer(201, { room: { ...ROOM, code: 'R7K4X9QM' } });
    await joinRoomByCode('r7k4-x9qm', byCode);
    expect(JSON.parse(byCode.mock.calls[0]?.[1]?.body as string)).toEqual({ code: 'r7k4-x9qm' });
  });

  it('tells apart each reason a join is refused', async () => {
    const refuse = (code: string, status: number) => answer(status, { error: { code } });
    expect((await joinRoom('travel', 'event', 'x', refuse('AGREEMENT_REQUIRED', 403))).status).toBe(
      'agreement',
    );
    expect((await joinRoom('travel', 'event', 'x', refuse('ALREADY_IN_ROOM', 409))).status).toBe(
      'already',
    );
    expect((await joinRoomByCode('R7K4X9QM', refuse('ROOM_FULL', 409))).status).toBe('full');
    expect((await joinRoomByCode('nope', refuse('INVALID_CODE', 400))).status).toBe('invalid');
    expect((await joinRoomByCode('R7K4X9QM', answer(500))).status).toBe('error');
  });

  it('treats leaving a room you are not in as done', async () => {
    expect(
      await leaveRoom(
        vi.fn<typeof fetch>(() => Promise.resolve(new Response(null, { status: 204 }))),
      ),
    ).toBe(true);
    expect(await leaveRoom(answer(404))).toBe(true);
    expect(await leaveRoom(answer(500))).toBe(false);
  });

  it('records the agreement for purpose rooms and notice room-2', async () => {
    const request = answer(201);
    expect(await recordRoomConsent('te', 'granted', request)).toBe(true);
    expect(JSON.parse(request.mock.calls[0]?.[1]?.body as string)).toEqual({
      purposeId: 'rooms',
      noticeVersion: 'room-2',
      locale: 'te',
      decision: 'granted',
    });
  });

  it('shows the code in two easy groups', () => {
    expect(formatRoomCode('R7K4X9QM')).toBe('R7K4-X9QM');
  });
});

describe('room names and share text', () => {
  it('builds the name from keys in the person’s language', async () => {
    await setLocale('en');
    const none = () => null;
    expect(roomName(ROOM as Parameters<typeof roomName>[0], none)).toBe('Car pool · Hyderabad · 2');
    expect(
      roomName(
        { theme: 'stay', anchorKind: 'ghat', anchorId: 'kotilingala-revu', seq: 1 },
        () => 'Kotilingala',
      ),
    ).toBe('Stay · Kotilingala · 1');
    expect(roomName({ theme: 'travel', anchorKind: 'event', anchorId: 'x', seq: 3 }, none)).toBe(
      'Travel · Godavari Pushkaralu 2027 · 3',
    );
    await setLocale('te');
    expect(roomName(ROOM as Parameters<typeof roomName>[0], none)).toBe('కార్ పూల్ · హైదరాబాద్ · 2');
  });

  it('has a name for every place and theme in every language', async () => {
    for (const locale of LOCALES) {
      await setLocale(locale);
      for (const id of ROOM_PLACES) {
        expect(anchorName('place', id, () => null)).not.toBe(id);
        expect(t(`rooms.place.${id === 'other-india' ? 'otherIndia' : id}` as MessageKey)).not.toBe(
          '',
        );
      }
      for (const theme of ROOM_THEMES) expect(t(`rooms.theme.${theme}`)).not.toBe('');
    }
  });

  it('puts the room name and code in the message to friends, and nothing about members', async () => {
    await setLocale('en');
    const text = roomShareText('Car pool · Hyderabad · 2', 'R7K4-X9QM');
    expect(text).toContain('Car pool · Hyderabad · 2');
    expect(text).toContain('R7K4-X9QM');
    expect(text).toContain('Pushkara Mitra');
    expect(text).not.toMatch(/\{|\}/);
  });
});

describe('chat client', () => {
  const MSG = {
    id: 'a'.repeat(26),
    who: 'abc123def456',
    name: 'Ravi',
    text: 'Namaste',
    at: '2027-07-23T05:00:00.000Z',
    reply: null,
  };

  it('reads the feed, asks only for newer messages and says when the person left the room', async () => {
    const request = answer(200, {
      me: MSG.who,
      members: [{ who: MSG.who, name: 'Ravi' }],
      messages: [MSG],
    });
    const feed = await loadChat('2027-07-23T04:00:00.000Z', request);
    expect(typeof feed === 'object' && feed?.messages[0]?.text).toBe('Namaste');
    expect(request.mock.calls[0]?.[0] as string).toContain('/api/v1/rooms/messages?since=');
    expect(await loadChat(null, answer(409))).toBe('not-in-room');
    expect(await loadChat(null, answer(500))).toBeNull();
    expect(await loadChat(null, answer(200, { me: 1 }))).toBeNull();
    expect(await loadChat(null, () => Promise.reject(new Error('offline')))).toBeNull();
  });

  it('sends only the text and the reply id, and maps every refusal', async () => {
    const request = answer(201, { message: MSG });
    const sent = await sendChat('Namaste', MSG.id, request);
    expect(sent.status).toBe('sent');
    expect(JSON.parse(request.mock.calls[0]?.[1]?.body as string)).toEqual({
      text: 'Namaste',
      replyTo: MSG.id,
    });
    const code = (status: number, value: string) => answer(status, { error: { code: value } });
    expect((await sendChat('x', null, code(403, 'AGREEMENT_REQUIRED'))).status).toBe('agreement');
    expect((await sendChat('x', null, code(403, 'CHAT_LOCKED'))).status).toBe('locked');
    expect((await sendChat('x', null, code(422, 'MESSAGE_NOT_ALLOWED'))).status).toBe('refused');
    expect((await sendChat('x', null, code(409, 'NOT_IN_ROOM'))).status).toBe('not-in-room');
    expect((await sendChat('x', null, answer(500))).status).toBe('error');
    const slow = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response('{}', { status: 429, headers: { 'Retry-After': '3' } })),
    );
    expect((await sendChat('x', null, slow)).status).toBe('slow');
    const limit = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response('{}', { status: 429, headers: { 'Retry-After': '3600' } })),
    );
    expect((await sendChat('x', null, limit)).status).toBe('limit');
  });

  it('reports a person without learning how many others reported them', async () => {
    expect(await reportPerson(MSG.who, 'abuse', answer(201, { status: 'received' }))).toBe(
      'received',
    );
    expect(await reportPerson(MSG.who, 'abuse', answer(201, { status: 'duplicate' }))).toBe(
      'duplicate',
    );
    expect(await reportPerson(MSG.who, 'spam', answer(429))).toBe('limit');
    expect(await reportPerson(MSG.who, 'other', answer(500))).toBe('error');
  });

  it('has every chat string in all three languages', () => {
    const keys = Object.keys(
      (
        JSON.parse(readFileSync(join(import.meta.dirname, '..', 'i18n', 'en.json'), 'utf8')) as {
          messages: object;
        }
      ).messages,
    ).filter((key) => key.startsWith('rooms.chat.'));
    expect(keys.length).toBeGreaterThan(30);
    for (const locale of LOCALES) {
      const catalogue = JSON.parse(
        readFileSync(join(import.meta.dirname, '..', 'i18n', `${locale}.json`), 'utf8'),
      ) as { messages: Record<string, string> };
      for (const key of keys) expect(catalogue.messages[key], `${locale}:${key}`).toBeTruthy();
    }
  });
});
