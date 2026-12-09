import { useSignal } from '@preact/signals';
import { useRef } from 'preact/hooks';
import {
  findGroups,
  requestToJoin,
  type FoundGroup,
  type RequestOutcome,
} from '../../shared/group/groupClient';
import { t, type MessageKey } from '../../shared/i18n/i18n';
import { Icon } from '../../shared/ui/Icon';

const OUTCOME_NOTE: Readonly<Record<Exclude<RequestOutcome, 'sent'>, MessageKey>> = {
  'in-group': 'fg.explore.inGroup',
  full: 'fg.explore.full',
  removed: 'fg.explore.removed',
  error: 'fg.explore.error',
};

const GROUP_ID = /^[a-z2-7]{26}$/;

/**
 * Explore Groups, as drawn in the design: a search box, the matching groups with a Join button, and a
 * prompt to create a group. Search is by the start of a group's name or by its group ID only; nobody is
 * searched by mobile number. Groups stay private, so nothing is listed until something is searched for.
 * Join sends a request that the group's leader approves.
 */
export function ExploreGroups({
  canJoin,
  onCreate,
}: {
  readonly canJoin: boolean;
  readonly onCreate: () => void;
}) {
  const query = useSignal('');
  const results = useSignal<readonly FoundGroup[] | null>(null);
  const problem = useSignal<MessageKey | null>(null);
  const busy = useSignal(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(0);

  const search = async (): Promise<void> => {
    const text = query.value.trim();
    if (Array.from(text).length < 3 && !GROUP_ID.test(text.toLowerCase())) {
      results.value = null;
      problem.value = text === '' ? null : 'fg.explore.tooShort';
      return;
    }
    latest.current += 1;
    const mine = latest.current;
    problem.value = null;
    try {
      const found = await findGroups(text);
      if (mine !== latest.current) return;
      if (found === 'short') problem.value = 'fg.explore.tooShort';
      else if (found === 'error') problem.value = 'fg.explore.error';
      else results.value = found;
    } catch {
      if (mine === latest.current) problem.value = 'fg.explore.error';
    }
  };

  const ask = async (group: FoundGroup): Promise<void> => {
    busy.value = true;
    problem.value = null;
    try {
      const outcome = await requestToJoin(group.id);
      if (outcome === 'sent') {
        results.value = (results.value ?? []).map((g) =>
          g.id === group.id ? { ...g, requested: true } : g,
        );
      } else {
        problem.value = OUTCOME_NOTE[outcome];
      }
    } catch {
      problem.value = 'fg.explore.error';
    } finally {
      busy.value = false;
    }
  };

  return (
    <section class="fg-explore" aria-label={t('fg.groups.exploreTab')}>
      <div class="fg-search">
        <Icon name="search" size={22} />
        <input
          type="search"
          autocomplete="off"
          maxLength={40}
          aria-label={t('fg.explore.label')}
          placeholder={t('fg.explore.placeholder')}
          value={query.value}
          onInput={(event) => {
            query.value = event.currentTarget.value;
            if (timer.current !== null) clearTimeout(timer.current);
            timer.current = setTimeout(() => void search(), 400);
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            if (timer.current !== null) clearTimeout(timer.current);
            void search();
          }}
        />
      </div>
      {canJoin ? null : (
        <p class="notice" role="status">
          {t('fg.explore.inGroup')}
        </p>
      )}
      {problem.value === null ? null : (
        <p class="group-panel__hint group-panel__hint--alert" role="alert">
          {t(problem.value)}
        </p>
      )}
      {results.value === null ? (
        <p class="note">{t('fg.explore.hint')}</p>
      ) : (
        <>
          <h2 class="fg-explore__title">{t('fg.explore.results')}</h2>
          {results.value.length === 0 ? (
            <p class="note" role="status">
              {t('fg.explore.none')}
            </p>
          ) : null}
          {results.value.map((group, index) => (
            <div key={group.id} class="fg-group-row fg-group-row--found">
              <img
                src={`/design/group-${String((index % 3) + 1)}.webp`}
                width={64}
                height={64}
                alt=""
                aria-hidden="true"
              />
              <span>
                <b>{group.name}</b>
                <small>
                  <Icon name="group" size={16} />
                  {t('fg.groups.members', { n: group.memberCount })}
                  <i class="fg-dot" aria-hidden="true" />
                  {t('fg.groups.active')}
                </small>
              </span>
              <button
                type="button"
                class="fg-join"
                disabled={busy.value || !canJoin || group.requested}
                onClick={() => void ask(group)}
              >
                {t(group.requested ? 'fg.explore.requested' : 'fg.explore.join')}
              </button>
            </div>
          ))}
        </>
      )}
      {canJoin ? (
        <div class="fg-cant">
          <span class="fg-cant__icon" aria-hidden="true">
            <Icon name="group" size={26} />
          </span>
          <span class="fg-cant__text">
            <b>{t('fg.explore.cantFind')}</b>
            {t('fg.explore.cantFindBody')}
          </span>
          <button type="button" class="fg-button" onClick={onCreate}>
            {t('fg.groups.createButton')}
          </button>
        </div>
      ) : null}
    </section>
  );
}
