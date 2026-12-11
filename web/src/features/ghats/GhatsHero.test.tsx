import { render } from 'preact-render-to-string';
import { afterEach, describe, expect, it } from 'vitest';
import { GHATS } from '../../shared/data/fixtures';
import { riverResource, type LiveRiver } from '../../shared/data/river';
import { GhatsHero, heroRiverLevel } from './GhatsHero';

const reading = (status: LiveRiver['status'], id: LiveRiver['id'] = 'rajahmundry'): LiveRiver => ({
  id,
  name: id,
  levelM: 10,
  warningM: 17.5,
  dangerM: 19.5,
  trend: null,
  observedAt: '2026-12-11T03:00:00.000Z',
  status,
});

afterEach(() => {
  riverResource.state.value = { status: 'loading' };
});

describe('GhatsHero river wave', () => {
  it('shows no level when there is no official reading', () => {
    expect(heroRiverLevel(null)).toBe('noData');
    expect(heroRiverLevel([])).toBe('noData');
  });

  it('shows the most severe official reading', () => {
    expect(heroRiverLevel([reading('low')])).toBe('low');
    expect(heroRiverLevel([reading('low'), reading('high', 'dowleswaram')])).toBe('high');
    expect(heroRiverLevel([reading('moderate'), reading('low', 'dowleswaram')])).toBe('moderate');
  });

  it('renders a flat line, not a rising wave, while the river service is off', () => {
    const html = render(<GhatsHero ghats={GHATS} />);
    expect(html).toContain('rwave--noData');
    expect(html).not.toContain('rwave--moderate');
  });

  it('renders the live level when the river service has a reading', () => {
    riverResource.state.value = {
      status: 'ready',
      data: [reading('high')],
      fetchedAt: Date.now(),
      refreshFailed: false,
    };
    expect(render(<GhatsHero ghats={GHATS} />)).toContain('rwave--high');
  });
});
