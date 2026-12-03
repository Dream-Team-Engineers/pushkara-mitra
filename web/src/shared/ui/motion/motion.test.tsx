import { render } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { accessibilityIssues } from '../../testing/html';
import { CountUp } from './CountUp';
import { FlipList } from './FlipList';
import { animateEl, prefersReducedMotion } from './motion';
import { RevealList } from './RevealList';
import { RiverWave, type RiverLevel } from './RiverWave';
import { WeatherGlyph } from './WeatherGlyph';

describe('zero-dep Preact motion kit', () => {
  it('treats SSR (no window) as reduced-motion and skips WAAPI safely', () => {
    expect(prefersReducedMotion()).toBe(true);
    expect(animateEl(null, [{ opacity: 0 }, { opacity: 1 }], { duration: 200 })).toBeNull();
  });

  it('renders CountUp immediately with exact formatted value and no inline styles', () => {
    const whole = render(<CountUp value={34} suffix="°C" className="weather__temp" />);
    expect(whole).toContain('34°C');
    expect(accessibilityIssues(whole)).toEqual([]);

    const decimal = render(<CountUp value={1.4} decimals={1} suffix=" mm" />);
    expect(decimal).toContain('1.4 mm');
    expect(accessibilityIssues(decimal)).toEqual([]);
  });

  it('renders RevealList and FlipList as accessible ul elements without inline styles', () => {
    const reveal = render(
      <RevealList>
        <li>One</li>
        <li>Two</li>
      </RevealList>,
    );
    expect(reveal).toContain('<ul class="card-list">');
    expect(reveal).toContain('<li>One</li>');
    expect(accessibilityIssues(reveal)).toEqual([]);

    const flip = render(
      <FlipList orderKey="a,b">
        <li data-flip-id="a">Alpha</li>
        <li data-flip-id="b">Beta</li>
      </FlipList>,
    );
    expect(flip).toContain('data-flip-id="a"');
    expect(accessibilityIssues(flip)).toEqual([]);
  });

  it.each(['clear', 'partly', 'cloudy', 'rain', 'thunder', 'fog', null] as const)(
    'renders accessible decorative WeatherGlyph for %s',
    (condition) => {
      const html = render(<WeatherGlyph condition={condition} />);
      expect(html).toContain('aria-hidden="true"');
      expect(accessibilityIssues(html)).toEqual([]);
    },
  );

  it.each(['noData', 'low', 'moderate', 'high'] satisfies readonly RiverLevel[])(
    'renders accessible decorative RiverWave for %s',
    (level) => {
      const html = render(<RiverWave level={level} />);
      expect(html).toContain(`rwave--${level}`);
      expect(html).toContain('aria-hidden="true"');
      expect(accessibilityIssues(html)).toEqual([]);
    },
  );
});
