import { useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { formatNumber, locale, t, type MessageKey } from '../../shared/i18n/i18n';
import {
  formatRoomCode,
  loadChat,
  recordRoomConsent,
  reportPerson,
  REPORT_REASONS,
  sendChat,
  type ChatMessage,
  type ChatPerson,
  type MyRoom,
  type ReportReason,
} from '../../shared/rooms/roomClient';
import { roomShareText } from '../../shared/rooms/roomNames';
import { Icon } from '../../shared/ui/Icon';

/**
 * A chat room (ADR 0025 amendment): short text messages, replies, a small menu with sharing and
 * reporting, and a prompt before leaving. No owners and no leaders: everybody is the same.
 */
const MAX = 300;
const POLL_MS = 4000;
const SLOW_POLL_MS = 10_000;
const IDLE_BEFORE_SLOW = 20;

type Problem =
  | 'rooms.chat.err.refused'
  | 'rooms.chat.err.slow'
  | 'rooms.chat.err.limit'
  | 'rooms.chat.err.locked'
  | 'rooms.chat.err.general';

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function clock(at: string): string {
  const date = new Date(at);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleTimeString(locale.value, { hour: '2-digit', minute: '2-digit' });
}

export default function ChatRoom({
  room,
  name,
  capacity,
  onLeave,
}: {
  readonly room: MyRoom;
  readonly name: string;
  readonly capacity: number;
  /** Called after the person confirmed leaving, or when the server says they are no longer in it. */
  readonly onLeave: (confirmed: boolean) => void;
}) {
  const messages = useSignal<readonly ChatMessage[]>([]);
  const members = useSignal<readonly ChatPerson[]>([]);
  const me = useSignal('');
  const text = useSignal('');
  const replyTo = useSignal<ChatMessage | null>(null);
  const problem = useSignal<Problem | null>(null);
  const loadFailed = useSignal(false);
  const sending = useSignal(false);
  const menuOpen = useSignal(false);
  const confirmLeave = useSignal(false);
  const reportOpen = useSignal(false);
  const reportWho = useSignal('');
  const reportReason = useSignal<ReportReason>('abuse');
  const reportNote = useSignal<
    'rooms.chat.reportDone' | 'rooms.chat.reportDuplicate' | Problem | null
  >(null);
  const agreeNeeded = useSignal(false);
  const agreeTicked = useSignal(false);
  const hidden = useSignal<readonly string[]>([]);
  const note = useSignal<'rooms.copied' | 'rooms.shareCopied' | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let idle = 0;
    const schedule = (): void => {
      timer = setTimeout(
        () => {
          void tick();
        },
        idle > IDLE_BEFORE_SLOW ? SLOW_POLL_MS : POLL_MS,
      );
    };
    const tick = async (): Promise<void> => {
      if (document.visibilityState === 'hidden') {
        schedule();
        return;
      }
      const last = messages.value.at(-1)?.at ?? null;
      const feed = await loadChat(last);
      if (stopped) return;
      if (feed === 'not-in-room') {
        onLeave(false);
        return;
      }
      if (feed === null) {
        loadFailed.value = true;
      } else {
        loadFailed.value = false;
        me.value = feed.me;
        members.value = feed.members;
        const known = new Set(messages.value.map((m) => m.id));
        const fresh = feed.messages.filter((m) => !known.has(m.id));
        if (fresh.length > 0) messages.value = [...messages.value, ...fresh];
        idle = fresh.length > 0 ? 0 : idle + 1;
      }
      schedule();
    };
    void tick();
    return () => {
      stopped = true;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [room.id]);

  // Keep the newest message in view, unless the person has scrolled up to read.
  useEffect(() => {
    const el = list.current;
    if (el !== null && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages.value.length]);

  const visible = messages.value.filter((m) => !hidden.value.includes(m.who));
  const others = members.value.filter((m) => m.who !== me.value);
  const code = formatRoomCode(room.code);

  const send = async (): Promise<void> => {
    const body = text.value.trim();
    if (body === '' || sending.value) return;
    sending.value = true;
    const result = await sendChat(body, replyTo.value?.id ?? null);
    sending.value = false;
    if (result.status === 'sent') {
      problem.value = null;
      text.value = '';
      replyTo.value = null;
      stick.current = true;
      if (!messages.value.some((m) => m.id === result.message.id)) {
        messages.value = [...messages.value, result.message];
      }
      return;
    }
    if (result.status === 'agreement') {
      agreeNeeded.value = true;
      return;
    }
    if (result.status === 'not-in-room') {
      onLeave(false);
      return;
    }
    problem.value = {
      refused: 'rooms.chat.err.refused',
      slow: 'rooms.chat.err.slow',
      limit: 'rooms.chat.err.limit',
      locked: 'rooms.chat.err.locked',
      error: 'rooms.chat.err.general',
    }[result.status] as Problem;
  };

  const agree = async (): Promise<void> => {
    if (!agreeTicked.value) return;
    if (await recordRoomConsent(locale.value)) {
      agreeNeeded.value = false;
      agreeTicked.value = false;
      problem.value = null;
      await send();
    } else {
      problem.value = 'rooms.chat.err.general';
    }
  };

  const share = (): void => {
    const message = roomShareText(name, code);
    const opened =
      typeof navigator.share === 'function'
        ? navigator.share({ title: name, text: message }).then(() => true)
        : Promise.resolve(false);
    void opened
      .catch(() => true)
      .then(async (done) => {
        if (!done) note.value = (await copyText(message)) ? 'rooms.shareCopied' : null;
      });
    menuOpen.value = false;
  };

  const submitReport = async (): Promise<void> => {
    if (reportWho.value === '') return;
    const result = await reportPerson(reportWho.value, reportReason.value);
    reportNote.value =
      result === 'received'
        ? 'rooms.chat.reportDone'
        : result === 'duplicate'
          ? 'rooms.chat.reportDuplicate'
          : result === 'limit'
            ? 'rooms.chat.err.limit'
            : 'rooms.chat.err.general';
    if (result === 'received') reportWho.value = '';
  };

  return (
    <div class="group-compact cr">
      <section class="group-panel cr__panel" aria-label={name}>
        <div class="cr__bar">
          <div class="cr__title">
            <strong>{name}</strong>
            <span class="note">
              {t('rooms.members', {
                count: formatNumber(members.value.length || room.members),
                max: formatNumber(capacity),
              })}
            </span>
          </div>
          <button
            type="button"
            class="cr__icon"
            title={t('rooms.chat.switch')}
            aria-label={t('rooms.chat.switch')}
            onClick={() => {
              menuOpen.value = false;
              confirmLeave.value = true;
            }}
          >
            <Icon name="layers" size={16} />
          </button>
          <button
            type="button"
            class="cr__icon"
            title={t('rooms.chat.menu')}
            aria-label={t('rooms.chat.menu')}
            aria-expanded={menuOpen.value}
            onClick={() => {
              menuOpen.value = !menuOpen.value;
            }}
          >
            <Icon name="dots" size={16} />
          </button>
        </div>

        {menuOpen.value ? (
          <ul class="cr__menu">
            <li>
              <button type="button" onClick={share}>
                <Icon name="share" size={16} />
                <span>{t('rooms.share')}</span>
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => {
                  void copyText(code).then((ok) => {
                    note.value = ok ? 'rooms.copied' : null;
                  });
                  menuOpen.value = false;
                }}
              >
                <Icon name="copy" size={16} />
                <span>
                  {t('rooms.copy')}: {code}
                </span>
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => {
                  reportOpen.value = true;
                  reportNote.value = null;
                  menuOpen.value = false;
                }}
              >
                <Icon name="alert" size={16} />
                <span>{t('rooms.chat.report')}</span>
              </button>
            </li>
            {hidden.value.length > 0 ? (
              <li>
                <button
                  type="button"
                  onClick={() => {
                    hidden.value = [];
                    menuOpen.value = false;
                  }}
                >
                  <Icon name="search" size={16} />
                  <span>
                    {t('rooms.chat.showHidden', { count: formatNumber(hidden.value.length) })}
                  </span>
                </button>
              </li>
            ) : null}
            <li>
              <button
                type="button"
                onClick={() => {
                  menuOpen.value = false;
                  confirmLeave.value = true;
                }}
              >
                <Icon name="close" size={16} />
                <span>{t('rooms.leave')}</span>
              </button>
            </li>
          </ul>
        ) : null}

        {note.value === null ? null : (
          <p class="note" role="status">
            {t(note.value)}
          </p>
        )}

        {confirmLeave.value ? (
          <div class="cr__confirm" role="alertdialog" aria-label={t('rooms.chat.switchAsk')}>
            <p>{t('rooms.chat.switchAsk')}</p>
            <div class="cr__row">
              <button
                type="button"
                class="button button--compact"
                onClick={() => {
                  confirmLeave.value = false;
                  onLeave(true);
                }}
              >
                {t('rooms.chat.switchYes')}
              </button>
              <button
                type="button"
                class="button button--secondary button--compact"
                onClick={() => {
                  confirmLeave.value = false;
                }}
              >
                {t('rooms.chat.stay')}
              </button>
            </div>
          </div>
        ) : null}

        {reportOpen.value ? (
          <div class="cr__report" role="group" aria-label={t('rooms.chat.report')}>
            <label class="group-field" for="cr-who">
              <span>{t('rooms.chat.reportWho')}</span>
              <select
                id="cr-who"
                value={reportWho.value}
                onChange={(event) => {
                  reportWho.value = event.currentTarget.value;
                  reportNote.value = null;
                }}
              >
                <option value="">{t('rooms.chat.pickWho')}</option>
                {others.map((person) => (
                  <option key={person.who} value={person.who}>
                    {person.name}
                  </option>
                ))}
              </select>
            </label>
            <label class="group-field" for="cr-why">
              <span>{t('rooms.chat.reportReason')}</span>
              <select
                id="cr-why"
                value={reportReason.value}
                onChange={(event) => {
                  reportReason.value = event.currentTarget.value as ReportReason;
                }}
              >
                {REPORT_REASONS.map((reason) => (
                  <option key={reason} value={reason}>
                    {t(`rooms.chat.reason.${reason}` as MessageKey)}
                  </option>
                ))}
              </select>
            </label>
            {reportNote.value === null ? null : (
              <p class="note" role="status">
                {t(reportNote.value)}
              </p>
            )}
            <div class="cr__row">
              <button
                type="button"
                class="button button--compact"
                disabled={reportWho.value === ''}
                onClick={() => {
                  void submitReport();
                }}
              >
                {t('rooms.chat.reportSend')}
              </button>
              <button
                type="button"
                class="button button--secondary button--compact"
                onClick={() => {
                  reportOpen.value = false;
                }}
              >
                {t('rooms.chat.reportClose')}
              </button>
            </div>
          </div>
        ) : null}

        <div
          class="cr__list"
          ref={list}
          role="log"
          aria-live="polite"
          onScroll={(event) => {
            const el = event.currentTarget;
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
          }}
        >
          {visible.length === 0 ? <p class="note">{t('rooms.chat.empty')}</p> : null}
          {visible.map((m) => {
            const mine = m.who === me.value;
            return (
              <div key={m.id} class={mine ? 'cr__msg cr__msg--me' : 'cr__msg'}>
                <p class="cr__meta">
                  <strong>{mine ? t('rooms.chat.you') : m.name}</strong>
                  <span>{clock(m.at)}</span>
                </p>
                {m.reply === null ? null : (
                  <p class="cr__quote">
                    <strong>{m.reply.name}</strong> {m.reply.text}
                  </p>
                )}
                <p class="cr__text">{m.text}</p>
                <p class="cr__acts">
                  <button
                    type="button"
                    onClick={() => {
                      replyTo.value = m;
                    }}
                  >
                    {t('rooms.chat.reply')}
                  </button>
                  {mine ? null : (
                    <button
                      type="button"
                      onClick={() => {
                        hidden.value = [...hidden.value, m.who];
                      }}
                    >
                      {t('rooms.chat.hide')}
                    </button>
                  )}
                </p>
              </div>
            );
          })}
        </div>
        {loadFailed.value ? (
          <p class="note" role="status">
            {t('rooms.chat.err.load')}
          </p>
        ) : null}

        <p class="cr__rules">{t('rooms.chat.rules')}</p>

        {agreeNeeded.value ? (
          <div class="cr__confirm">
            <p>{t('rooms.chat.agreeAgain')}</p>
            <label class="rm__agree">
              <input
                type="checkbox"
                checked={agreeTicked.value}
                onChange={(event) => {
                  agreeTicked.value = event.currentTarget.checked;
                }}
              />
              <span>{t('rooms.agree')}</span>
            </label>
            <button
              type="button"
              class="button button--compact"
              disabled={!agreeTicked.value}
              onClick={() => {
                void agree();
              }}
            >
              {t('rooms.chat.agreeButton')}
            </button>
          </div>
        ) : null}

        {replyTo.value === null ? null : (
          <p class="cr__replying">
            <span>{t('rooms.chat.replyingTo', { name: replyTo.value.name })}</span>
            <button
              type="button"
              aria-label={t('rooms.chat.cancelReply')}
              onClick={() => {
                replyTo.value = null;
              }}
            >
              <Icon name="close" size={14} />
            </button>
          </p>
        )}
        {problem.value === null ? null : (
          <p class="notice" role="alert">
            {t(problem.value)}
          </p>
        )}
        <div class="cr__composer">
          <textarea
            rows={1}
            maxLength={MAX}
            value={text.value}
            placeholder={t('rooms.chat.placeholder')}
            aria-label={t('rooms.chat.placeholder')}
            onInput={(event) => {
              text.value = event.currentTarget.value;
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                void send();
              }
            }}
          />
          <button
            type="button"
            class="cr__send"
            aria-label={t('rooms.chat.send')}
            title={t('rooms.chat.send')}
            disabled={sending.value || text.value.trim() === ''}
            onClick={() => {
              void send();
            }}
          >
            <Icon name="next" size={18} />
          </button>
        </div>
        <p class="cr__count">
          {t('rooms.chat.counter', {
            count: formatNumber(text.value.length),
            max: formatNumber(MAX),
          })}
        </p>
      </section>
    </div>
  );
}
