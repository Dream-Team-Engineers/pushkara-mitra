import type { ComponentChildren } from 'preact';
import { Bi } from './Bi';
import { current, hrefFor, type RouteId, type RouteState } from '../../app/router';
import { pair, t, type MessageKey } from '../i18n/i18n';
import { Icon } from './Icon';
import { LanguageButton } from './LanguageSheet';

interface NavItem {
  readonly id: RouteId;
  readonly label: MessageKey;
  /** Screens that belong under this tab, as drawn in the design. */
  readonly also?: readonly RouteState[];
}

const NAV_BEFORE: readonly NavItem[] = [
  { id: 'home', label: 'nav.home', also: ['ghats'] },
  { id: 'group', label: 'fg.nav.groups' },
];
const NAV_AFTER: readonly NavItem[] = [
  { id: 'help', label: 'nav.sosTab' },
  { id: 'profile', label: 'fg.nav.profile' },
];

function NavLink({ item }: { readonly item: NavItem }) {
  const active = current.value;
  const on = active === item.id || item.also?.includes(active) === true;
  return (
    <a
      href={hrefFor(item.id)}
      aria-current={on ? 'page' : undefined}
      class={item.id === 'help' ? 'bottom-bar__sos' : undefined}
    >
      <i class={`fg-nav-icon fg-nav-icon--${item.id}`} aria-hidden="true" />
      <span>{t(item.label)}</span>
    </a>
  );
}

/**
 * Home, Group, the raised Menu button, SOS and Me (M8, owner meeting minutes). Menu holds every
 * other screen, Quick Access included; Events and Map moved there from the bar.
 */
export function BottomBar() {
  return (
    <nav class="bottom-bar" aria-label={t('nav.main')}>
      {NAV_BEFORE.map((item) => (
        <NavLink key={item.id} item={item} />
      ))}
      <a
        class="bottom-bar__fab"
        href={hrefFor('menu')}
        aria-current={current.value === 'menu' ? 'page' : undefined}
      >
        <i class="fg-nav-icon fg-nav-icon--menu" aria-hidden="true" />
        <span>{t('nav.menu')}</span>
      </a>
      {NAV_AFTER.map((item) => (
        <NavLink key={item.id} item={item} />
      ))}
    </nav>
  );
}

/** The design's top bar: back, a centred title and optional actions. */
export function TopBar({
  title,
  back = 'home',
  language = true,
  children,
}: {
  readonly title: string;
  readonly back?: RouteId;
  /** Off where the screen has its own language control. */
  readonly language?: boolean;
  readonly children?: ComponentChildren;
}) {
  return (
    <div class="fg-top">
      <a class="fg-icon-button" href={hrefFor(back)} aria-label={t('nav.back')}>
        <Icon name="back" size={24} />
      </a>
      <h1 id="screen-title" tabIndex={-1}>
        {title}
      </h1>
      <div class="fg-top__end">
        {children}
        {language ? <LanguageButton /> : null}
      </div>
    </div>
  );
}

export function ScreenHeader({
  titleKey,
  subtitleKey,
}: {
  readonly titleKey: MessageKey;
  readonly subtitleKey?: MessageKey;
}) {
  return (
    <div class="screen-header">
      <a class="back-link" href={hrefFor('home')}>
        <Icon name="back" size={20} />
        <span>{t('nav.back')}</span>
      </a>
      <LanguageButton />
      <h1 id="screen-title" tabIndex={-1}>
        {t(titleKey)}
      </h1>
      {subtitleKey === undefined ? null : (
        <p class="screen-header__sub">{pair(titleKey).secondary ?? t(subtitleKey)}</p>
      )}
    </div>
  );
}

/** Shown on every screen whose feature is an inert prototype (flags off, nothing is sent). */
export function PrototypeBanner() {
  return (
    <p class="proto-banner" role="note">
      <Icon name="info" size={20} />
      <span>{t('app.prototypeBanner')}</span>
    </p>
  );
}

export function Section({
  titleKey,
  children,
}: {
  readonly titleKey: MessageKey;
  readonly children: ComponentChildren;
}) {
  return (
    <section class="section">
      <h2 class="section__title">
        <Bi k={titleKey} />
      </h2>
      {children}
    </section>
  );
}
