import type { SourceLink } from '../data/sourceLinks';
import { locale, t } from '../i18n/i18n';
import { Icon } from './Icon';

/** One colour per kind of task: trips and stays saffron, culture navy, everything else teal. */
const TONES: Record<string, string> = {
  train: 'saffron',
  bus: 'saffron',
  plane: 'saffron',
  bed: 'saffron',
  temple: 'navy',
  partners: 'navy',
  book: 'navy',
};

/**
 * Display-only operator cards: the same reviewed content as LinkCards (publisher, note, checked
 * date) but with no hyperlink — the pilgrim reads where to book, the app never navigates away.
 * Cards keep the link-card look so the two stay visually consistent.
 */
export function InfoCards({ links }: { readonly links: readonly SourceLink[] }) {
  const lang = locale.value;
  return (
    <ul class="card-list link-cards">
      {links.map((link) => (
        <li key={link.id}>
          <div class="card link-card" lang={lang}>
            <span
              class={
                TONES[link.icon] === undefined
                  ? 'link-card__icon'
                  : `link-card__icon link-card__icon--${TONES[link.icon] ?? ''}`
              }
            >
              <Icon name={link.icon} />
            </span>
            <span class="link-card__body">
              <span class="card__title">{link.title[lang]}</span>
              <span class="card__meta">{link.note[lang]}</span>
              <span class="stamp">
                <span>{t('state.source', { source: link.publisher })}</span>
                {link.checked === null ? (
                  <span class="badge badge--warn">{t('links.ownerConfirm')}</span>
                ) : (
                  <span>{t('links.checkedOn', { date: link.checked })}</span>
                )}
              </span>
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}
