import notoTeluguOfl from '../../../public/fonts/NotoSansTelugu-OFL.txt?raw';
import { t } from '../../shared/i18n/i18n';
import { Bi } from '../../shared/ui/Bi';
import { ScreenHeader } from '../../shared/ui/Layout';
import {
  DATA_SOURCE_NOTICES,
  FONT_NOTICES,
  SOFTWARE_NOTICES,
  type Notice,
} from '../settings/notices';

function CreditsList({ items }: { readonly items: readonly Notice[] }) {
  return (
    <ul class="notice-list">
      {items.map((item) => (
        <li key={item.name}>
          <span>
            {item.name} · {item.licence}
          </span>
          {item.licenceTextPath === undefined ? null : (
            <a href={item.licenceTextPath}>
              <Bi k="settings.about.licenceText" />
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Credits, data attributions, and the full SIL OFL 1.1 licence text for self-hosted fonts. */
export default function CreditsScreen() {
  return (
    <>
      <ScreenHeader titleKey="credits.title" subtitleKey="credits.subtitle" />
      <section class="b-card" aria-labelledby="credits-fonts-title">
        <h2 id="credits-fonts-title" class="b-card__title">
          <Bi k="settings.about.fonts" />
        </h2>
        <CreditsList items={FONT_NOTICES} />
      </section>
      <section class="b-card" aria-labelledby="credits-ofl-title">
        <h2 id="credits-ofl-title" class="b-card__title">
          <Bi k="credits.oflHeading" />
        </h2>
        <pre class="note credits-ofl">{notoTeluguOfl}</pre>
      </section>
      <section class="b-card" aria-labelledby="credits-software-title">
        <h2 id="credits-software-title" class="b-card__title">
          <Bi k="settings.about.software" />
        </h2>
        <CreditsList items={SOFTWARE_NOTICES} />
      </section>
      <section class="b-card" aria-labelledby="credits-data-title">
        <h2 id="credits-data-title" class="b-card__title">
          <Bi k="settings.about.dataSources" />
        </h2>
        <CreditsList items={DATA_SOURCE_NOTICES} />
      </section>
      <p class="note">{t('settings.about.reviewPending')}</p>
    </>
  );
}
