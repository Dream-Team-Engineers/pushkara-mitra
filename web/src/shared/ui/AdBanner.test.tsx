import { render } from 'preact-render-to-string';
import { afterEach, describe, expect, it } from 'vitest';
import { current } from '../../app/router';
import { setLocale } from '../i18n/i18n';
import { AdBanner } from './AdBanner';

afterEach(async () => {
  current.value = 'home';
  await setLocale('te');
});

describe('AdBanner', () => {
  it('shows one labelled sponsored line on inner pages', () => {
    current.value = 'ghats';
    const html = render(<AdBanner />);
    expect(html).toContain('marquee--ad');
    expect(html).toContain('ad-banner__text');
  });

  it('never shows on SOS/Help, and Home keeps its own strip', () => {
    current.value = 'help';
    expect(render(<AdBanner />)).toBe('');
    current.value = 'home';
    expect(render(<AdBanner />)).toBe('');
  });
});
