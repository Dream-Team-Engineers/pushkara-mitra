import { hrefFor } from '../../app/router';
import { user } from '../../shared/auth/google';
import { locale, LOCALE_NAMES, t } from '../../shared/i18n/i18n';
import { Icon, type IconName } from '../../shared/ui/Icon';
import { TopBar } from '../../shared/ui/Layout';
import Account from './Account';

function Row({
  href,
  icon,
  label,
  value,
}: {
  readonly href: string;
  readonly icon: IconName;
  readonly label: string;
  readonly value?: string;
}) {
  return (
    <li>
      <a href={href}>
        <span class="fg-menu__icon">
          <Icon name={icon} size={23} />
        </span>
        <span class="fg-menu__label">{label}</span>
        {value === undefined ? null : <span class="fg-menu__value">{value}</span>}
        <Icon name="next" size={14} />
      </a>
    </li>
  );
}

/** My Profile, as drawn in the design, with sign-in and account actions below the menu. */
export default function ProfileScreen() {
  const name = user.value?.name ?? '';
  return (
    <div class="fg-profile">
      <TopBar title={t('fg.profile.title')} />
      <div class="fg-profile__banner">
        <img src="/design/sos-foot.webp" alt="" aria-hidden="true" />
        <span class="fg-avatar" aria-hidden="true">
          {name === '' ? <Icon name="person" size={56} /> : name.slice(0, 1).toUpperCase()}
        </span>
      </div>
      <h2>{name === '' ? t('fg.pass.pilgrim') : name}</h2>
      <p class="fg-profile__role">{t('fg.profile.role')}</p>
      <ul class="fg-menu">
        <Row href={hrefFor('pass')} icon="calendar" label={t('fg.profile.pass')} />
        <Row href={hrefFor('ghats')} icon="bookmark" label={t('fg.profile.saved')} />
        <Row href={hrefFor('map')} icon="download" label={t('fg.profile.offline')} />
        <Row
          href={hrefFor('settings')}
          icon="globe"
          label={t('fg.profile.language')}
          value={LOCALE_NAMES[locale.value]}
        />
        <Row href={hrefFor('alerts')} icon="bell" label={t('fg.profile.notifications')} />
        <Row href={hrefFor('help')} icon="question" label={t('fg.profile.help')} />
        <Row href={hrefFor('about')} icon="info" label={t('fg.profile.about')} />
      </ul>
      <div class="fg-profile__account">
        <Account />
      </div>
    </div>
  );
}
