import { signal } from '@preact/signals';
import type { MessageKey } from '../shared/i18n/i18n';

/** Hash routes until a Worker app-shell fallback exists and is tested (ADR 0011, Hosting). */
export const ROUTE_IDS = [
  'home',
  'group',
  'map',
  'ghats',
  'stay',
  'travel',
  'help',
  'updates',
  'conditions',
  'weather',
  'partners',
  'partner',
  'advertise',
  'about',
  'credits',
  'alerts',
  'settings',
  'privacy',
  'deleteAccount',
  'language',
  'onboarding',
  'login',
  'profile',
  'menu',
] as const;
export type RouteId = (typeof ROUTE_IDS)[number];
export type RouteState = RouteId | 'notFound';

export interface RouteInfo {
  readonly id: RouteId;
  readonly path: string;
  readonly titleKey: MessageKey;
}

export const ROUTES: readonly RouteInfo[] = [
  { id: 'home', path: '/', titleKey: 'app.name' },
  { id: 'group', path: '/group', titleKey: 'module.group.title' },
  { id: 'map', path: '/map', titleKey: 'module.map.title' },
  { id: 'ghats', path: '/ghats', titleKey: 'module.ghats.title' },
  { id: 'stay', path: '/stay', titleKey: 'module.stay.title' },
  { id: 'travel', path: '/travel', titleKey: 'module.travel.title' },
  { id: 'help', path: '/help', titleKey: 'module.help.title' },
  { id: 'updates', path: '/updates', titleKey: 'module.updates.title' },
  { id: 'conditions', path: '/conditions', titleKey: 'module.conditions.title' },
  { id: 'weather', path: '/weather', titleKey: 'weather.page.title' },
  { id: 'partners', path: '/partners', titleKey: 'module.partners.title' },
  { id: 'partner', path: '/partner', titleKey: 'module.partner.title' },
  { id: 'advertise', path: '/advertise', titleKey: 'module.advertise.title' },
  { id: 'about', path: '/about', titleKey: 'module.about.title' },
  { id: 'credits', path: '/credits', titleKey: 'credits.title' },
  { id: 'alerts', path: '/alerts', titleKey: 'alerts.title' },
  { id: 'settings', path: '/settings', titleKey: 'settings.title' },
  { id: 'privacy', path: '/privacy', titleKey: 'privacy.title' },
  { id: 'deleteAccount', path: '/delete-account', titleKey: 'delete.title' },
  { id: 'language', path: '/language', titleKey: 'fg.profile.language' },
  { id: 'onboarding', path: '/onboarding', titleKey: 'app.name' },
  { id: 'login', path: '/login', titleKey: 'login.title' },
  { id: 'profile', path: '/profile', titleKey: 'fg.profile.title' },
  { id: 'menu', path: '/menu', titleKey: 'nav.menu' },
];

export function hrefFor(id: RouteId): string {
  const route = ROUTES.find((candidate) => candidate.id === id);
  return `#${route?.path ?? '/'}`;
}

export function titleKeyFor(state: RouteState): MessageKey {
  if (state === 'notFound') return 'status.notFound.title';
  return ROUTES.find((candidate) => candidate.id === state)?.titleKey ?? 'app.name';
}

/** Accepts `#`, `#/`, `#/ghats`, `#/ghats/` and `#/ghats?x=1`; anything else is not found. */
export function parseHash(hash: string): RouteState {
  const withoutMarker = hash.startsWith('#') ? hash.slice(1) : hash;
  const [rawPath = ''] = withoutMarker.split('?');
  if (rawPath === '' || rawPath === '/') return 'home';
  const path = rawPath.length > 1 && rawPath.endsWith('/') ? rawPath.slice(0, -1) : rawPath;
  return ROUTES.find((candidate) => candidate.path === path)?.id ?? 'notFound';
}

export const current = signal<RouteState>('home');

/** Starts listening to hash changes. Returns a stop function. */
export function startRouter(): () => void {
  const sync = (): void => {
    const hash = window.location.hash;
    if (hash === '' && window.location.pathname !== '/') {
      const pathRoute = parseHash(`#${window.location.pathname}`);
      if (pathRoute !== 'notFound') {
        current.value = pathRoute;
        return;
      }
    }
    current.value = parseHash(hash);
  };
  sync();
  window.addEventListener('hashchange', sync);
  return () => {
    window.removeEventListener('hashchange', sync);
  };
}
