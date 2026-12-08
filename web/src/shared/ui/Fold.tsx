import type { ComponentChildren } from 'preact';
import { Icon, type IconName } from './Icon';

/** A closed panel in the design's card style, for the controls the drawings do not show. */
export function Fold({
  id,
  icon,
  label,
  open = false,
  children,
}: {
  readonly id?: string;
  readonly icon: IconName;
  readonly label: string;
  /** Opens the panel when something inside needs to be seen, such as live location sharing. */
  readonly open?: boolean;
  readonly children: ComponentChildren;
}) {
  return (
    <details id={id} class="fg-fold" open={open}>
      <summary>
        <Icon name={icon} size={22} />
        <span>{label}</span>
        <Icon name="next" size={16} />
      </summary>
      <div class="fg-fold__body">{children}</div>
    </details>
  );
}
