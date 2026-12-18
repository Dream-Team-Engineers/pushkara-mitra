import { t, type MessageKey } from '../i18n/i18n';
import { Icon, type IconName } from './Icon';

export interface ModeOption<V extends string> {
  readonly value: V;
  readonly label: MessageKey;
  readonly icon: IconName;
}

/**
 * The app's option buttons: one rounded strip, an icon and a label per option, the chosen one
 * outlined in the theme colour (the Travel tab's Train / Bus / Flight style). Every new set of
 * choice buttons uses this, so all tabs keep the same look (docs/design/interface-foundation.md).
 */
export function ModeButtons<V extends string>({
  legend,
  options,
  selected,
  onSelect,
}: {
  readonly legend: MessageKey;
  readonly options: readonly ModeOption<V>[];
  readonly selected: V | null;
  readonly onSelect: (value: V) => void;
}) {
  return (
    <div
      class="fg-modes"
      role="group"
      aria-label={t(legend)}
      style={{ gridTemplateColumns: `repeat(${String(options.length)}, 1fr)` }}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          class="fg-mode"
          aria-pressed={selected === option.value}
          onClick={() => {
            onSelect(option.value);
          }}
        >
          <span>
            <Icon name={option.icon} size={22} />
            {t(option.label)}
          </span>
        </button>
      ))}
    </div>
  );
}
