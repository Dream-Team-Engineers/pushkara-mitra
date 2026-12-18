/**
 * Kill switches. Every risky feature sits behind a flag that fails closed: a flag is on only when the
 * matching Worker variable is exactly `enabled`. A missing, empty or misspelt value means off.
 * Flags are set per environment (wrangler.toml `[env.<name>.vars]` or the dashboard), never in code.
 */
export type KillSwitch =
  | 'group-location'
  | 'groups'
  | 'group-messages'
  | 'chat-rooms'
  | 'chat-messages'
  | 'sos'
  | 'crowd'
  | 'pilgrim-pass'
  | 'photo-upload'
  | 'payments'
  | 'donations'
  | 'missing-person-reports'
  | 'metrics'
  | 'partners'
  | 'partner-push'
  | 'weather'
  | 'alerts'
  | 'river'
  | 'stays'
  | 'travel'
  | 'help-points'
  | 'culture'
  | 'youtube';

export interface FlagProvider {
  isEnabled(flag: KillSwitch): boolean;
}

/** Worker variable that turns each switch on. */
export const FLAG_VARIABLES: Readonly<Record<KillSwitch, string>> = {
  'group-location': 'FLAG_GROUP_LOCATION',
  groups: 'FLAG_GROUPS',
  'group-messages': 'FLAG_GROUP_MESSAGES',
  'chat-rooms': 'FLAG_CHAT_ROOMS',
  'chat-messages': 'FLAG_CHAT_MESSAGES',
  sos: 'FLAG_SOS',
  crowd: 'FLAG_CROWD',
  'pilgrim-pass': 'FLAG_PILGRIM_PASS',
  'photo-upload': 'FLAG_PHOTO_UPLOAD',
  payments: 'FLAG_PAYMENTS',
  donations: 'FLAG_DONATIONS',
  'missing-person-reports': 'FLAG_MISSING_PERSON_REPORTS',
  metrics: 'FLAG_METRICS',
  partners: 'FLAG_PARTNERS',
  'partner-push': 'FLAG_PARTNER_PUSH',
  weather: 'FLAG_WEATHER',
  alerts: 'FLAG_ALERTS',
  river: 'FLAG_RIVER',
  stays: 'FLAG_STAYS',
  travel: 'FLAG_TRAVEL',
  'help-points': 'FLAG_HELP_POINTS',
  culture: 'FLAG_CULTURE',
  youtube: 'FLAG_YOUTUBE',
};

/** Fails closed: every risky feature is off. */
export const failClosedFlags: FlagProvider = {
  isEnabled: () => false,
};

/** Reads switches from the Worker environment. Anything other than `enabled` is off. */
export function envFlags(env: object): FlagProvider {
  const vars = env as Record<string, unknown>;
  return {
    isEnabled: (flag) => vars[FLAG_VARIABLES[flag]] === 'enabled',
  };
}
