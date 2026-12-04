import { locale, t } from '../i18n/i18n';
import { computePanchang } from '../panchang/panchang';
import { now } from '../data/time';
import { Bi } from './Bi';
import { Icon } from './Icon';

/**
 * 100% offline, on-device Panchangam & Sun timings card for Rajamahendravaram (IST).
 * Uses astronomical computation (Lahiri ayanamsa). Official Pushkara Snanam muhurthams
 * must still come from Endowments / District Administration notices.
 */
export function PanchangStrip() {
  const lang = locale.value;
  const p = computePanchang(now.value, lang);
  return (
    <section class="b-card ghat-card__more" aria-labelledby="panchang-title">
      <div class="weather__top">
        <span class="weather__pills">
          <Icon name="updates" size={18} />
          <h2 id="panchang-title" class="card__title">
            <Bi k="panchang.title" />
          </h2>
        </span>
        <span class="card__meta">
          {p.vara} · {p.dateIso}
        </span>
      </div>
      <p class="card__meta">
        {t('panchang.sunrise', { time: p.sunrise })} · {t('panchang.sunset', { time: p.sunset })}
      </p>
      <ul class="tags">
        <li>
          {p.paksha} · {p.tithi}
        </li>
        <li>{t('panchang.nakshatra', { name: p.nakshatra })}</li>
        <li>{t('panchang.yoga', { name: p.yoga })}</li>
      </ul>
      <details class="note">
        <summary>{t('panchang.timingsMore')}</summary>
        <dl class="tile-grid">
          <div class="tile">
            <dt class="card__meta">{t('panchang.brahma')}</dt>
            <dd>
              {p.brahmaMuhurta.start}–{p.brahmaMuhurta.end}
            </dd>
          </div>
          <div class="tile">
            <dt class="card__meta">{t('panchang.abhijit')}</dt>
            <dd>
              {p.abhijit.start}–{p.abhijit.end}
            </dd>
          </div>
          <div class="tile">
            <dt class="card__meta">{t('panchang.rahu')}</dt>
            <dd>
              {p.rahuKalam.start}–{p.rahuKalam.end}
            </dd>
          </div>
          <div class="tile">
            <dt class="card__meta">{t('panchang.yamaganda')}</dt>
            <dd>
              {p.yamaganda.start}–{p.yamaganda.end}
            </dd>
          </div>
          <div class="tile">
            <dt class="card__meta">{t('panchang.gulika')}</dt>
            <dd>
              {p.gulika.start}–{p.gulika.end}
            </dd>
          </div>
          <div class="tile">
            <dt class="card__meta">{t('panchang.karana')}</dt>
            <dd>{p.karana}</dd>
          </div>
        </dl>
        <p class="stamp">
          <span>{t('panchang.note')}</span>
        </p>
      </details>
    </section>
  );
}
