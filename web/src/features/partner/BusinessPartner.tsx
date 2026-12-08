import { useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { hrefFor } from '../../app/router';
import { renderCredentialButton, user } from '../../shared/auth/google';
import { ghatsResource } from '../../shared/data/resources';
import { useResource } from '../../shared/data/useResource';
import { locale, t, type MessageKey } from '../../shared/i18n/i18n';
import {
  addListing,
  applyAsBusiness,
  BUSINESS_CATEGORIES,
  BUSINESS_SERVICES,
  loadBusiness,
  MAX_BUSINESS_LISTINGS,
  removeListing,
  type BusinessCategory,
  type BusinessListing,
  type BusinessMe,
  type ListingInput,
} from '../../shared/partners/businessClient';
import type { PartnerResult } from '../../shared/partners/partnersClient';
import { Bi } from '../../shared/ui/Bi';
import { ChipGroup, type ChipOption } from '../../shared/ui/Chips';
import { ScreenHeader } from '../../shared/ui/Layout';

/**
 * Partner with us (owner decision 2026-12-07): pandits, shop owners, small business owners and others
 * register the ghats and dates where pilgrims can find them. Separate from Volunteers: a person may do
 * both, each is approved by staff on its own, and there is no availability switch here. Fixed choices
 * only; name and email are never typed (the server takes them from a fresh Google token, DI-27).
 */
export const CATEGORY_LABEL: Readonly<Record<BusinessCategory, MessageKey>> = {
  pandit: 'business.category.pandit',
  shop: 'business.category.shop',
  small_business: 'business.category.smallBusiness',
  misc: 'business.category.misc',
};

export const SERVICE_LABEL: Readonly<Record<string, MessageKey>> = {
  pinda_pradanam: 'business.service.pindaPradanam',
  snanam_puja: 'business.service.snanamPuja',
  homam: 'business.service.homam',
  other_rituals: 'business.service.otherRituals',
  puja_items: 'business.service.pujaItems',
  food_snacks: 'business.service.foodSnacks',
  clothes: 'business.service.clothes',
  souvenirs: 'business.service.souvenirs',
  tea_food_stall: 'business.service.teaFoodStall',
  local_transport: 'business.service.localTransport',
  photography: 'business.service.photography',
  lodging_help: 'business.service.lodgingHelp',
  other: 'business.service.other',
};

const CATEGORY_OPTIONS: readonly ChipOption<BusinessCategory>[] = BUSINESS_CATEGORIES.map(
  (value) => ({ value, label: CATEGORY_LABEL[value] }),
);

const RESULT_TEXT: Readonly<Record<Exclude<PartnerResult, 'ok'>, MessageKey>> = {
  unavailable: 'pv.unavailable',
  signin: 'pv.signin',
  refused: 'pv.refused',
  limited: 'business.limit',
  failed: 'pv.error',
};

/** Today as a plain YYYY-MM-DD in the phone's own calendar. */
function todayLocal(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${String(now.getFullYear())}-${month}-${day}`;
}

/** The choices of one listing: category, service, ghat, dates. Calls `onChange` with a valid input or null. */
function ListingFields({
  idPrefix,
  onChange,
}: {
  readonly idPrefix: string;
  readonly onChange: (input: ListingInput | null) => void;
}) {
  const category = useSignal<BusinessCategory>('pandit');
  const service = useSignal<string>(BUSINESS_SERVICES.pandit[0] ?? '');
  const ghat = useSignal('');
  const from = useSignal(todayLocal());
  const to = useSignal(todayLocal());
  const ghats = useResource(ghatsResource);
  const list = ghats.status === 'ready' ? ghats.data : [];

  const emit = (): void => {
    const valid =
      ghat.value !== '' && from.value !== '' && to.value !== '' && to.value >= from.value;
    onChange(
      valid
        ? {
            category: category.value,
            service: service.value,
            ghatId: ghat.value,
            fromDate: from.value,
            toDate: to.value,
          }
        : null,
    );
  };
  useEffect(emit, []);

  return (
    <>
      <ChipGroup
        legend="business.category.legend"
        options={CATEGORY_OPTIONS}
        selected={category.value}
        onSelect={(value) => {
          category.value = value;
          service.value = BUSINESS_SERVICES[value][0] ?? '';
          emit();
        }}
      />
      <div class="field">
        <label for={`${idPrefix}-service`}>
          <Bi k="business.service.label" />
        </label>
        <select
          id={`${idPrefix}-service`}
          value={service.value}
          onChange={(event) => {
            service.value = event.currentTarget.value;
            emit();
          }}
        >
          {BUSINESS_SERVICES[category.value].map((value) => (
            <option key={value} value={value}>
              {t(SERVICE_LABEL[value] ?? 'business.service.other')}
            </option>
          ))}
        </select>
      </div>
      <div class="field">
        <label for={`${idPrefix}-ghat`}>
          <Bi k="business.ghat.label" />
        </label>
        <select
          id={`${idPrefix}-ghat`}
          value={ghat.value}
          onChange={(event) => {
            ghat.value = event.currentTarget.value;
            emit();
          }}
        >
          <option value="">{t('business.ghat.choose')}</option>
          {list.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </div>
      <div class="field">
        <label for={`${idPrefix}-from`}>{t('business.from')}</label>
        <input
          id={`${idPrefix}-from`}
          type="date"
          value={from.value}
          onChange={(event) => {
            from.value = event.currentTarget.value;
            if (to.value < from.value) to.value = from.value;
            emit();
          }}
        />
      </div>
      <div class="field">
        <label for={`${idPrefix}-to`}>{t('business.to')}</label>
        <input
          id={`${idPrefix}-to`}
          type="date"
          min={from.value}
          value={to.value}
          onChange={(event) => {
            to.value = event.currentTarget.value;
            emit();
          }}
        />
      </div>
    </>
  );
}

function RegisterForm({ onDone }: { readonly onDone: () => void }) {
  const input = useSignal<ListingInput | null>(null);
  const consent = useSignal(false);
  const adult = useSignal(false);
  const problem = useSignal<MessageKey | null>(null);
  const sending = useSignal(false);
  const slot = useRef<HTMLDivElement>(null);
  const ready = consent.value && adult.value && input.value !== null;

  useEffect(() => {
    const parent = slot.current;
    if (!ready || parent === null) return;
    problem.value = null;
    renderCredentialButton(parent, (credential) => {
      const choice = input.value;
      if (credential === null || choice === null) {
        problem.value = 'pv.error';
        return;
      }
      sending.value = true;
      applyAsBusiness({ ...choice, credential, locale: locale.value })
        .then((result) => {
          sending.value = false;
          if (result === 'ok') onDone();
          else problem.value = RESULT_TEXT[result];
        })
        .catch(() => {
          sending.value = false;
          problem.value = 'pv.error';
        });
    }).catch(() => {
      problem.value = 'pv.error';
    });
  }, [ready]);

  return (
    <>
      <p class="note">{t('business.intro')}</p>
      <ListingFields
        idPrefix="biz"
        onChange={(next) => {
          input.value = next;
        }}
      />
      <div class="field field--check">
        <input
          id="biz-consent"
          type="checkbox"
          checked={consent.value}
          onChange={(event) => {
            consent.value = event.currentTarget.checked;
          }}
        />
        <label for="biz-consent">{t('business.consent')}</label>
      </div>
      <div class="field field--check">
        <input
          id="biz-adult"
          type="checkbox"
          checked={adult.value}
          onChange={(event) => {
            adult.value = event.currentTarget.checked;
          }}
        />
        <label for="biz-adult">{t('pv.adult')}</label>
      </div>
      {ready ? (
        <>
          <p class="note">{t('pv.apply.hint')}</p>
          <div ref={slot} />
        </>
      ) : (
        <p class="note">{t('business.first')}</p>
      )}
      {sending.value ? <p role="status">{t('pv.apply.sending')}</p> : null}
      {problem.value === null ? null : (
        <p class="notice" role="alert">
          {t(problem.value)}
        </p>
      )}
      <p class="note">{t('business.privacy')}</p>
    </>
  );
}

function ListingRow({
  listing,
  names,
  onRemove,
  busy,
}: {
  readonly listing: BusinessListing;
  readonly names: ReadonlyMap<string, string>;
  readonly onRemove: () => void;
  readonly busy: boolean;
}) {
  return (
    <li class="card">
      <p class="card__title">
        {t(CATEGORY_LABEL[listing.category])} ·{' '}
        {t(SERVICE_LABEL[listing.service] ?? 'business.service.other')}
      </p>
      <p class="card__meta">
        {names.get(listing.ghatId) ?? listing.ghatId} · {listing.fromDate} – {listing.toDate}
      </p>
      <div class="actions">
        <button type="button" class="button button--secondary" disabled={busy} onClick={onRemove}>
          {t('business.remove')}
        </button>
      </div>
    </li>
  );
}

function Manage({
  me,
  reload,
}: {
  readonly me: Extract<BusinessMe, { listings: readonly BusinessListing[] }>;
  readonly reload: () => void;
}) {
  const next = useSignal<ListingInput | null>(null);
  const busy = useSignal(false);
  const problem = useSignal<MessageKey | null>(null);
  const adding = useSignal(false);
  const ghats = useResource(ghatsResource);
  const names = new Map(
    ghats.status === 'ready' ? ghats.data.map((ghat) => [ghat.id, ghat.name] as const) : [],
  );
  const full = me.listings.length >= MAX_BUSINESS_LISTINGS;
  const done = (result: PartnerResult): void => {
    busy.value = false;
    problem.value = result === 'ok' ? null : RESULT_TEXT[result];
    if (result === 'ok') {
      adding.value = false;
      reload();
    }
  };
  const fail = (): void => {
    busy.value = false;
    problem.value = 'pv.error';
  };
  return (
    <>
      <p class="notice">
        {t(me.status === 'approved' ? 'business.status.approved' : `pv.status.${me.status}`)}
      </p>
      <section class="b-card" aria-labelledby="biz-mine-title">
        <h2 id="biz-mine-title" class="section__title">
          <Bi k="business.mine" />
        </h2>
        {me.listings.length === 0 ? (
          <p class="note">{t('business.none')}</p>
        ) : (
          <ul class="list">
            {me.listings.map((listing) => (
              <ListingRow
                key={listing.id}
                listing={listing}
                names={names}
                busy={busy.value}
                onRemove={() => {
                  busy.value = true;
                  removeListing(listing.id).then(done).catch(fail);
                }}
              />
            ))}
          </ul>
        )}
        {full ? <p class="note">{t('business.limit')}</p> : null}
      </section>
      {me.status === 'rejected' || me.status === 'suspended' || full ? null : adding.value ? (
        <section class="b-card" aria-labelledby="biz-add-title">
          <h2 id="biz-add-title" class="section__title">
            <Bi k="business.addPlace" />
          </h2>
          <ListingFields
            idPrefix="biz-add"
            onChange={(value) => {
              next.value = value;
            }}
          />
          <div class="actions">
            <button
              type="button"
              class="button"
              disabled={busy.value || next.value === null}
              onClick={() => {
                const input = next.value;
                if (input === null) return;
                busy.value = true;
                addListing(input).then(done).catch(fail);
              }}
            >
              {t('business.add')}
            </button>
            <button
              type="button"
              class="button button--secondary"
              onClick={() => {
                adding.value = false;
              }}
            >
              {t('business.cancel')}
            </button>
          </div>
        </section>
      ) : (
        <div class="actions">
          <button
            type="button"
            class="button button--secondary"
            onClick={() => {
              adding.value = true;
            }}
          >
            {t('business.addPlace')}
          </button>
        </div>
      )}
      {problem.value === null ? null : <p class="notice">{t(problem.value)}</p>}
      <p class="note">{t('business.volunteerNote')}</p>
    </>
  );
}

export default function BusinessPartner() {
  const me = useSignal<BusinessMe | null>(null);
  const failed = useSignal(false);
  const signedIn = user.value !== null;
  const who = user.value?.email ?? '';

  const reload = (): void => {
    loadBusiness()
      .then((next) => {
        me.value = next;
        failed.value = false;
      })
      .catch(() => {
        failed.value = true;
      });
  };
  useEffect(() => {
    me.value = null;
    if (!signedIn) return;
    reload();
  }, [signedIn, who]);

  const current = me.value;
  let body;
  if (!signedIn || current?.status === 'signin') {
    body = (
      <p class="notice">
        {t('pv.signin')} <a href={hrefFor('profile')}>{t('nav.me')}</a>
      </p>
    );
  } else if (failed.value) {
    body = <p class="notice">{t('pv.error')}</p>;
  } else if (current === null) {
    body = <p class="note">{t('pv.loading')}</p>;
  } else if (current.status === 'unavailable') {
    body = <p class="note">{t('pv.unavailable')}</p>;
  } else if (current.status === 'none') {
    body = <RegisterForm onDone={reload} />;
  } else if ('listings' in current) {
    body = <Manage me={current} reload={reload} />;
  }
  return (
    <>
      <ScreenHeader titleKey="module.partner.title" subtitleKey="module.partner.subtitle" />
      {body}
      <p class="note">
        <a href={hrefFor('help')}>{t('partners.emergency')}</a>
      </p>
    </>
  );
}
