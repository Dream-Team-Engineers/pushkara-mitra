import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { hrefFor } from '../../app/router';
import { user } from '../../shared/auth/google';
import {
  ROOM_EVENT_ID,
  ROOM_PLACES,
  type RoomAnchorKind,
  type RoomTheme,
} from '../../shared/data/roomPlaces';
import { formatNumber, locale, t, type MessageKey } from '../../shared/i18n/i18n';
import {
  formatRoomCode,
  joinRoom,
  joinRoomByCode,
  leaveRoom,
  loadRooms,
  recordRoomConsent,
  type JoinOutcome,
  type RoomDirectory,
} from '../../shared/rooms/roomClient';
import { anchorName, roomName, roomShareText } from '../../shared/rooms/roomNames';
import { useGhatNames } from '../../shared/group/notices';
import { Icon } from '../../shared/ui/Icon';
import ChatRoom from './ChatRoom';
import { ModeButtons, type ModeOption } from '../../shared/ui/ModeButtons';

/**
 * Rooms (ADR 0025, staging only): find company for travel, car pooling or a shared stay. Directory,
 * join, leave, a share code and "Share room details". No typed text and no position.
 */
const THEME_OPTIONS: readonly ModeOption<RoomTheme>[] = [
  { value: 'travel', label: 'rooms.theme.travel', icon: 'navigate' },
  { value: 'carpool', label: 'rooms.theme.carpool', icon: 'car' },
  { value: 'stay', label: 'rooms.theme.stay', icon: 'bed' },
];

type Load = RoomDirectory | 'loading' | 'unavailable' | 'signin';

const ERROR_KEY: Record<
  'agreement' | 'already' | 'full' | 'invalid' | 'locked' | 'error',
  MessageKey
> = {
  locked: 'rooms.chat.err.locked',
  agreement: 'rooms.err.agreement',
  already: 'rooms.err.already',
  full: 'rooms.err.full',
  invalid: 'rooms.err.invalid',
  error: 'rooms.err.general',
};

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export default function Rooms() {
  const load = useSignal<Load>('loading');
  const theme = useSignal<RoomTheme>('travel');
  const anchor = useSignal(`event:${ROOM_EVENT_ID}`);
  const agreed = useSignal(false);
  const busy = useSignal(false);
  const problem = useSignal<MessageKey | null>(null);
  const typedCode = useSignal('');
  const note = useSignal<'copied' | 'shared' | null>(null);
  const ghats = useGhatNames();
  const signedIn = user.value !== null;
  const who = user.value?.email ?? '';
  const ghatName = (id: string): string | null => ghats.find((g) => g.id === id)?.name ?? null;

  const refresh = async (): Promise<void> => {
    const directory = await loadRooms();
    load.value = directory ?? 'unavailable';
  };

  useEffect(() => {
    if (!signedIn) return;
    load.value = 'loading';
    void refresh();
  }, [signedIn, who]);

  if (!signedIn || load.value === 'signin') {
    return (
      <div class="group-compact">
        <section class="group-panel" aria-label={t('rooms.title')}>
          <p class="note">{t('rooms.signin')}</p>
          <a class="button" href={hrefFor('profile')}>
            <Icon name="person" size={18} />
            <span>{t('rooms.signinLink')}</span>
          </a>
        </section>
      </div>
    );
  }
  const current = load.value;
  if (current === 'loading') return <p class="note">{t('rooms.loading')}</p>;
  if (current === 'unavailable') return <p class="notice">{t('rooms.unavailable')}</p>;

  const finish = async (result: JoinOutcome): Promise<void> => {
    busy.value = false;
    if (result.status === 'joined') {
      problem.value = null;
      typedCode.value = '';
      await refresh();
      return;
    }
    problem.value = ERROR_KEY[result.status];
  };

  /** The agreement is recorded when the person joins, never before they tick it. */
  const agree = async (): Promise<boolean> => {
    if (!agreed.value) {
      problem.value = 'rooms.err.agreement';
      return false;
    }
    if (!(await recordRoomConsent(locale.value))) {
      problem.value = 'rooms.err.general';
      return false;
    }
    return true;
  };

  const join = async (): Promise<void> => {
    busy.value = true;
    if (!(await agree())) {
      busy.value = false;
      return;
    }
    const [kind, id] = anchor.value.split(':') as [RoomAnchorKind, string];
    await finish(await joinRoom(theme.value, kind, id));
  };

  const joinWithCode = async (): Promise<void> => {
    busy.value = true;
    if (!(await agree())) {
      busy.value = false;
      return;
    }
    await finish(await joinRoomByCode(typedCode.value));
  };

  const leave = async (): Promise<void> => {
    if (!window.confirm(t('rooms.leaveConfirm'))) return;
    busy.value = true;
    await leaveRoom();
    busy.value = false;
    note.value = null;
    await refresh();
  };

  const mine = current.mine;
  if (mine !== null && current.chat) {
    return (
      <ChatRoom
        room={mine}
        name={roomName(mine, ghatName)}
        capacity={current.capacity}
        onLeave={(confirmed) => {
          void (async () => {
            if (confirmed) await leaveRoom();
            note.value = null;
            await refresh();
          })();
        }}
      />
    );
  }
  if (mine !== null) {
    const name = roomName(mine, ghatName);
    const text = roomShareText(name, formatRoomCode(mine.code));
    return (
      <div class="group-compact rm">
        <section class="group-panel" aria-labelledby="rm-mine">
          <h2 id="rm-mine">{t('rooms.mine')}</h2>
          <p class="rm__name">{name}</p>
          <p class="note">
            {t('rooms.members', {
              count: formatNumber(mine.members),
              max: formatNumber(current.capacity),
            })}
          </p>
          <p class="rm__code" aria-label={t('rooms.code.yours')}>
            <span class="rm__code-label">{t('rooms.code.yours')}</span>
            <strong>{formatRoomCode(mine.code)}</strong>
          </p>
          <div class="rm__actions">
            <button
              type="button"
              class="button"
              onClick={() => {
                const share =
                  typeof navigator.share === 'function'
                    ? navigator.share({ title: name, text }).then(() => true)
                    : Promise.resolve(false);
                void share
                  .catch(() => true)
                  .then(async (opened) => {
                    if (opened) return;
                    note.value = (await copyText(text)) ? 'shared' : null;
                  });
              }}
            >
              <Icon name="share" size={18} />
              <span>{t('rooms.share')}</span>
            </button>
            <button
              type="button"
              class="button button--secondary"
              onClick={() => {
                void copyText(formatRoomCode(mine.code)).then((ok) => {
                  note.value = ok ? 'copied' : null;
                });
              }}
            >
              <span>{t('rooms.copy')}</span>
            </button>
          </div>
          {note.value === null ? null : (
            <p class="note" role="status">
              {t(note.value === 'copied' ? 'rooms.copied' : 'rooms.shareCopied')}
            </p>
          )}
          <p class="note">{t('rooms.noChat')}</p>
          <button
            type="button"
            class="button button--secondary"
            disabled={busy.value}
            onClick={() => {
              void leave();
            }}
          >
            <span>{t('rooms.leave')}</span>
          </button>
        </section>
      </div>
    );
  }

  return (
    <div class="group-compact rm">
      <section class="group-panel" aria-labelledby="rm-title">
        <h2 id="rm-title">{t('rooms.title')}</h2>
        <p class="note">{t('rooms.intro')}</p>

        <p class="rm__label">{t('rooms.theme.label')}</p>
        <ModeButtons
          legend="rooms.theme.label"
          options={THEME_OPTIONS}
          selected={theme.value}
          onSelect={(value) => {
            theme.value = value;
          }}
        />

        <label class="group-field" for="rm-anchor">
          <span>{t('rooms.anchor.label')}</span>
          <select
            id="rm-anchor"
            value={anchor.value}
            onChange={(event) => {
              anchor.value = event.currentTarget.value;
            }}
          >
            <optgroup label={t('rooms.anchor.eventGroup')}>
              <option value={`event:${ROOM_EVENT_ID}`}>{t('rooms.anchor.event')}</option>
            </optgroup>
            <optgroup label={t('rooms.anchor.ghatGroup')}>
              {ghats.map((row) => (
                <option key={row.id} value={`ghat:${row.id}`}>
                  {row.name}
                </option>
              ))}
            </optgroup>
            <optgroup label={t('rooms.anchor.placeGroup')}>
              {ROOM_PLACES.map((id) => (
                <option key={id} value={`place:${id}`}>
                  {anchorName('place', id, ghatName)}
                </option>
              ))}
            </optgroup>
          </select>
        </label>

        <label class="rm__agree">
          <input
            type="checkbox"
            checked={agreed.value}
            onChange={(event) => {
              agreed.value = event.currentTarget.checked;
            }}
          />
          <span>{t('rooms.agree')}</span>
        </label>

        <button
          type="button"
          class="button"
          disabled={busy.value}
          onClick={() => {
            void join();
          }}
        >
          <Icon name="group" size={18} />
          <span>{busy.value ? t('rooms.joining') : t('rooms.join')}</span>
        </button>

        <label class="group-field" for="rm-code">
          <span>{t('rooms.code.label')}</span>
          <input
            id="rm-code"
            type="text"
            inputMode="text"
            autocomplete="off"
            autocapitalize="characters"
            maxLength={12}
            placeholder={t('rooms.code.placeholder')}
            value={typedCode.value}
            onInput={(event) => {
              typedCode.value = event.currentTarget.value;
            }}
          />
        </label>
        <button
          type="button"
          class="button button--secondary"
          disabled={busy.value || typedCode.value.trim() === ''}
          onClick={() => {
            void joinWithCode();
          }}
        >
          <span>{t('rooms.code.join')}</span>
        </button>

        {problem.value === null ? null : (
          <p class="notice" role="alert">
            {t(problem.value)}
          </p>
        )}
        {current.chat ? null : <p class="note">{t('rooms.noChat')}</p>}
      </section>

      <section class="group-panel" aria-labelledby="rm-open">
        <h2 id="rm-open">{t('rooms.open')}</h2>
        {current.rooms.length === 0 ? (
          <p class="note">{t('rooms.openEmpty')}</p>
        ) : (
          <ul class="rm__list">
            {current.rooms.map((room) => (
              <li key={room.id}>
                <span>{roomName(room, ghatName)}</span>
                <span class="note">
                  {room.members >= current.capacity
                    ? t('rooms.full')
                    : t('rooms.members', {
                        count: formatNumber(room.members),
                        max: formatNumber(current.capacity),
                      })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
