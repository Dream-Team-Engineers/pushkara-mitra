import { useEffect, useId, useRef } from 'preact/hooks';
import { locale, t, type MessageKey } from '../i18n/i18n';
import { computePanchang, to12Hour, type PanchangDay } from '../panchang/panchang';
import { now } from '../data/time';
import { Bi } from './Bi';
import { Icon } from './Icon';

const TIMINGS = [
  ['panchang.brahma', 'brahmaMuhurta', 'brahma'],
  ['panchang.abhijit', 'abhijit', 'abhijit'],
  ['panchang.rahu', 'rahuKalam', 'rahu'],
  ['panchang.yamaganda', 'yamaganda', 'yamaganda'],
  ['panchang.gulika', 'gulika', 'gulika'],
] as const satisfies readonly (readonly [MessageKey, keyof PanchangDay, string])[];

/** An icon cut from the owner's drawing (web/public/design/pg). Decoration only. */
function Art({
  name,
  size,
  tone,
}: {
  readonly name: string;
  readonly size: number;
  readonly tone?: string;
}) {
  return (
    <img
      class={tone ?? 'pg__ic'}
      src={`/design/pg/${name}.webp`}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
    />
  );
}

function Timing({
  icon,
  label,
  value,
}: {
  readonly icon: string;
  readonly label: string;
  readonly value: string;
}) {
  return (
    <div class="pg__tile">
      <Art name={icon} size={40} tone="pg__tile-icon" />
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/**
 * 100% offline, on-device Panchangam & Sun timings card for Rajamahendravaram (IST), drawn to the
 * owner's design. Uses astronomical computation (Lahiri ayanamsa). Official Pushkara Snanam
 * muhurthams must still come from Endowments / District Administration notices.
 */
export function PanchangStrip() {
  const titleId = useId();
  const p = computePanchang(now.value, locale.value);
  return (
    <section class="pg" aria-labelledby={titleId}>
      <img class="pg__art" src="/design/panchang-art.webp" alt="" aria-hidden="true" />
      <img class="pg__lotus" src="/design/pg/lotus.webp" alt="" aria-hidden="true" />
      <div class="pg__head">
        <span class="pg__badge">
          <Art name="calendar" size={32} />
        </span>
        <div>
          <h2 id={titleId}>
            <Bi k="fg.home.panchang" />
          </h2>
          <p>({t('home.city')})</p>
        </div>
      </div>
      <p class="pg__row">
        <Art name="date" size={20} />
        {p.vara} · {p.dateIso}
      </p>
      <p class="pg__row pg__sun">
        <span>
          <Art name="sunrise" size={20} />
          {t('panchang.sunrise', { time: to12Hour(p.sunrise) })}
        </span>
        <span>
          <Art name="sunrise" size={20} />
          {t('panchang.sunset', { time: to12Hour(p.sunset) })}
        </span>
      </p>
      <ul class="pg__chips">
        <li class="pg__chip--wide">
          <Art name="moon" size={19} tone="pg__ic pg__ic--ink" />
          {p.paksha} · {p.tithi}
        </li>
        <li>
          <Art name="star" size={19} tone="pg__ic pg__ic--ink" />
          {t('panchang.nakshatra', { name: p.nakshatra })}
        </li>
        <li>
          <Art name="yoga" size={21} tone="pg__ic pg__ic--ink" />
          {t('panchang.yoga', { name: p.yoga })}
        </li>
      </ul>
      <details class="pg__more" open>
        <summary>
          <Art name="clock" size={26} />
          <span>{t('panchang.timingsMore')}</span>
          <Icon name="chevron" size={20} />
        </summary>
        <dl class="pg__tiles">
          {TIMINGS.map(([label, key, icon]) => (
            <Timing
              key={key}
              icon={icon}
              label={t(label)}
              value={`${to12Hour(p[key].start)} – ${to12Hour(p[key].end)}`}
            />
          ))}
          <Timing icon="karana" label={t('panchang.karana')} value={p.karana} />
        </dl>
        <p class="pg__note">
          <Art name="info" size={24} tone="pg__ic pg__ic--ink" />
          <span>{t('panchang.note')}</span>
        </p>
      </details>
    </section>
  );
}

/**
 * The same card as a pop-up. A native modal dialog keeps focus inside, closes on Escape and gives
 * focus back to the button that opened it; a tap outside the card also closes it.
 */
export function PanchangPopup({ onClose }: { readonly onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      class="pg-pop"
      ref={dialog}
      aria-label={t('fg.home.panchang')}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <button
        type="button"
        class="pg-pop__close"
        aria-label={t('language.close')}
        onClick={() => {
          dialog.current?.close();
        }}
      >
        <Icon name="close" size={20} />
      </button>
      <PanchangStrip />
    </dialog>
  );
}
