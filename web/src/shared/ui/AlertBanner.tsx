import { useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import type { AlertItem } from '../data/alerts';
import { formatDate, t } from '../i18n/i18n';
import { Icon } from './Icon';
import { animateEl } from './motion/motion';

function AlertEntry({ item }: { readonly item: AlertItem }) {
  return (
    <div class="alert-banner__item">
      <p class="alert-banner__text">
        {item.severity === undefined ? null : (
          <span class="badge badge--warn">{t(`alerts.sev.${item.severity}`)}</span>
        )}
        <span> {item.title}</span>
      </p>
      {item.area === undefined ? null : (
        <p class="card__meta">{t('alerts.area', { area: item.area })}</p>
      )}
      {item.description === undefined ? null : <p class="card__meta">{item.description}</p>}
      {item.instruction === undefined ? null : <p class="card__meta">{item.instruction}</p>}
      <p class="alert-banner__meta">
        <span>
          {t('news.age', {
            source: item.source,
            when: formatDate(Date.parse(item.issuedAt)),
          })}
        </span>
        <a class="alert-banner__link" href={item.url} target="_blank" rel="noopener noreferrer">
          <span>{t('alerts.details')}</span>
          <Icon name="external" size={14} />
        </a>
      </p>
    </div>
  );
}

/**
 * Live official disaster/weather warning banner backed by GET /api/public/alerts (NDMA SACHET).
 * Renders nothing when FLAG_ALERTS is off or there are no recent alerts. Slides in smoothly on
 * arrival via WAAPI, clearly attributes the issuing authority and states independence, and lets
 * readers expand additional alerts without leaving the screen.
 */
export function AlertBanner({
  alerts,
  flush = false,
}: {
  readonly alerts: readonly AlertItem[] | null;
  readonly flush?: boolean;
}) {
  const expanded = useSignal(false);
  const rootRef = useRef<HTMLElement>(null);
  const extraRef = useRef<HTMLDivElement>(null);

  const count = alerts?.length ?? 0;
  useEffect(() => {
    if (count === 0) return;
    animateEl(
      rootRef.current,
      [
        { opacity: 0, transform: 'translate3d(0, -10px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { duration: 360, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    );
  }, [count]);

  useEffect(() => {
    if (!expanded.value) return;
    animateEl(
      extraRef.current,
      [
        { opacity: 0, transform: 'translate3d(0, -6px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { duration: 260, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    );
  }, [expanded.value]);

  if (alerts === null || alerts.length === 0) return null;
  const first = alerts[0];
  if (first === undefined) return null;
  const rest = alerts.slice(1);

  return (
    <section
      ref={rootRef}
      class={flush ? 'alert-banner alert-banner--flush' : 'alert-banner'}
      aria-labelledby="alert-banner-title"
      aria-live="polite"
    >
      <div class="alert-banner__head">
        <span class="alert-banner__badge">
          <Icon name="alert" size={16} />
          <h2 id="alert-banner-title" class="alert-banner__title">
            {t('alerts.heading')}
          </h2>
        </span>
        {rest.length > 0 ? (
          <button
            type="button"
            class="alert-banner__toggle"
            aria-expanded={expanded.value}
            onClick={() => {
              expanded.value = !expanded.value;
            }}
          >
            {expanded.value ? t('alerts.less') : t('alerts.more', { count: rest.length })}
          </button>
        ) : null}
      </div>
      <AlertEntry item={first} />
      {expanded.value && rest.length > 0 ? (
        <div ref={extraRef} class="alert-banner__extra">
          {rest.map((item) => (
            <AlertEntry key={item.id} item={item} />
          ))}
        </div>
      ) : null}
      <p class="alert-banner__note">{t('alerts.note')}</p>
    </section>
  );
}

/**
 * What the Safety notices screen and Conditions show when no alert is in force. `checked` is true
 * only when the feed was really read and is empty; while the feed is off or unavailable the card
 * says no verified advisory is shown, never that there is none.
 */
export function AlertsEmpty({ checked }: { readonly checked: boolean }) {
  return (
    <div class="sf-none">
      <img src="/design/safety-shield.webp" width={212} height={122} alt="" />
      <div>
        <h3>{t(checked ? 'alerts.noneRecent' : 'conditions.noneVerified')}</h3>
        <p>{t('conditions.safetyNote')}</p>
      </div>
    </div>
  );
}
