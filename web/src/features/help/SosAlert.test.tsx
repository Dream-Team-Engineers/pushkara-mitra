import { render } from 'preact-render-to-string';
import { afterEach, describe, expect, it } from 'vitest';
import { LOCALES, setLocale, t } from '../../shared/i18n/i18n';
import { accessibilityIssues } from '../../shared/testing/html';
import { SosAlert } from './SosAlert';

afterEach(async () => {
  await setLocale('te');
});

describe('SosAlert', () => {
  it.each(LOCALES)('offers the four kinds of help and says 112 is fastest in %s', async (code) => {
    await setLocale(code);
    const html = render(<SosAlert send={() => Promise.resolve({ kind: 'failed' })} />);
    expect(html).toContain(t('sos.alert.intro'));
    for (const key of [
      'sos.alert.medical',
      'sos.alert.lost',
      'sos.alert.crowd',
      'sos.alert.other',
    ] as const) {
      expect(html).toContain(t(key));
    }
    expect(accessibilityIssues(html)).toEqual([]);
  });

  it('never promises that help is coming', async () => {
    await setLocale('en');
    for (const key of ['sos.alert.notified', 'sos.alert.received', 'sos.alert.failed'] as const) {
      expect(t(key)).not.toMatch(/on (its|the) way|help is coming|confirmed\b(?! yet)/i);
      expect(t(key)).toContain('112');
    }
  });
});
