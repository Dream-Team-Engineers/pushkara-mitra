import { render } from 'preact-render-to-string';
import { afterEach, describe, expect, it } from 'vitest';
import AboutScreen from '../../features/about/Screen';
import AdvertiseScreen from '../../features/advertise/Screen';
import { hrefFor } from '../../app/router';
import { accessibilityIssues } from '../testing/html';
import { LOCALES, setLocale, t } from '../i18n/i18n';
import { MoreSheet, moreSheetOpen } from './MoreSheet';

afterEach(async () => {
  moreSheetOpen.value = false;
  await setLocale('te');
});

describe('More sheet', () => {
  it('renders nothing while closed', () => {
    expect(render(<MoreSheet />)).toBe('');
  });

  it.each(LOCALES)(
    'lists About, Advertise, Privacy and Share App accessibly in %s',
    async (code) => {
      await setLocale(code);
      moreSheetOpen.value = true;
      const html = render(<MoreSheet />);
      expect(html).toContain(`href="${hrefFor('about')}"`);
      expect(html).toContain(`href="${hrefFor('advertise')}"`);
      expect(html).toContain(`href="${hrefFor('privacy')}"`);
      expect(html).toContain(t('more.share'));
      expect(html).toContain('role="dialog"');
      expect(accessibilityIssues(html)).toEqual([]);
    },
  );
});

describe('About and Advertise screens', () => {
  it('About holds the contact form', () => {
    const html = render(<AboutScreen />);
    expect(html).toContain('id="contact-phone"');
    expect(accessibilityIssues(html)).toEqual([]);
  });

  it('Advertise offers an email link only, with no form', () => {
    const html = render(<AdvertiseScreen />);
    expect(html).toContain('href="mailto:');
    expect(html).not.toMatch(/<form\b|type="tel"/);
    expect(accessibilityIssues(html)).toEqual([]);
  });
});
