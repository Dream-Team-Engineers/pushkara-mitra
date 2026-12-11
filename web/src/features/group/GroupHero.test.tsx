import { render } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { FLAGS } from '../../shared/flags/flags';
import { t } from '../../shared/i18n/i18n';
import { GroupHero, GroupStoryGrid } from './GroupHero';

describe('group introduction while live location is off', () => {
  it('describes joining and the member list, and promises no live map', () => {
    expect(FLAGS.geolocation).toBe(false);
    const html = render(
      <>
        <GroupHero />
        <GroupStoryGrid />
      </>,
    );
    expect(html).toContain(t('group.hero.join.title'));
    expect(html).toContain(t('group.hero.list.title'));
    for (const promise of [
      'group.hero.sub',
      'group.hero.stepTwo.title',
      'group.hero.stepThree.title',
    ] as const) {
      expect(html).not.toContain(t(promise));
    }
  });
});
