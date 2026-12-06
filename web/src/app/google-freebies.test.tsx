import { render } from 'preact-render-to-string';
import { afterEach, describe, expect, it } from 'vitest';
import AlertsScreen from '../features/alerts/Screen';
import CreditsScreen from '../features/credits/Screen';
import { cmsNoticesResource } from '../shared/data/cms';
import { LOCALES, setLocale, t } from '../shared/i18n/i18n';
import { accessibilityIssues, countTag } from '../shared/testing/html';
import { MachineBadge } from '../shared/ui/MachineBadge';
import { YouTubeEmbed } from '../shared/ui/YouTubeEmbed';

afterEach(async () => {
  cmsNoticesResource.state.value = { status: 'loading' };
  await setLocale('te');
});

describe('Credits screen and OFL licence text', () => {
  it.each(LOCALES)('renders SIL OFL 1.1 text and font notices accessibly in %s', async (code) => {
    await setLocale(code);
    const html = render(<CreditsScreen />);
    expect(countTag(html, 'h1')).toBe(1);
    expect(html).toContain('SIL OPEN FONT LICENSE Version 1.1');
    expect(html).toContain('Noto Sans Telugu');
    expect(html).toContain('Noto Sans Devanagari');
    expect(accessibilityIssues(html)).toEqual([]);
  });
});

describe('Alerts screen and machine translation badge', () => {
  it('shows Machine translated badge only when isMachine is true', async () => {
    await setLocale('en');
    expect(render(<MachineBadge isMachine={false} />)).toBe('');
    expect(render(<MachineBadge isMachine={true} />)).toContain(t('badge.machineTranslated'));
  });

  it('renders verified CMS notices with machine badge in Telugu when machine translated', async () => {
    await setLocale('te');
    cmsNoticesResource.state.value = {
      status: 'ready',
      data: [
        {
          id: 'n1',
          title: {
            en: 'Shuttle active',
            te: 'షటిల్ బస్సులు అందుబాటులో ఉన్నాయి',
            hi: 'शटल उपलब्ध',
          },
          body: {
            en: 'Buses every 10 minutes',
            te: 'ప్రతి 10 నిమిషాలకు బస్సులు',
            hi: 'हर 10 मिनट में बसें',
          },
          isMachine: { te: true, hi: false },
          severity: 'info',
          topic: 'rjy',
          source: 'APSRTC',
          verifiedOn: '2027-06-26',
        },
      ],
      fetchedAt: Date.now(),
      refreshFailed: false,
    };
    const html = render(<AlertsScreen />);
    expect(countTag(html, 'h1')).toBe(1);
    expect(html).toContain(t('badge.machineTranslated'));
    expect(html).toContain('షటిల్ బస్సులు అందుబాటులో ఉన్నాయి');
    expect(accessibilityIssues(html)).toEqual([]);
  });
});

describe('YouTube click-to-load placeholder', () => {
  it('renders no iframe initially and shows the privacy notice', async () => {
    await setLocale('en');
    const html = render(
      <YouTubeEmbed
        videoId="abcDEF12345"
        title="Godavari Pushkaralu Briefing"
        channelTitle="AP I&PR"
        publishedAt="2027-06-25T10:00:00Z"
      />,
    );
    expect(html).not.toContain('<iframe');
    expect(html).not.toContain('youtube-nocookie.com/embed/');
    expect(html).toContain(t('youtube.notice'));
    expect(html).toContain(t('youtube.load'));
    expect(accessibilityIssues(html)).toEqual([]);
  });
});
