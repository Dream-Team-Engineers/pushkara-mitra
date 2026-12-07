import { render } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { Splash } from './Splash';

describe('Splash', () => {
  it("shows the design's picture, hidden from assistive technology", () => {
    const html = render(<Splash />);
    expect(html).toContain('class="splash fg-splash"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('/design/splash.webp');
  });

  it('has no inline styles and no interactive controls', () => {
    const html = render(<Splash />);
    expect(html).not.toContain('style=');
    expect(html).not.toContain('<button');
    expect(html).not.toContain('<a ');
  });
});
