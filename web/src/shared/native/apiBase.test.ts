import { describe, expect, it, vi } from 'vitest';
import { installApiBase, withApiBase } from './apiBase';

const BASE = 'https://worker.example.workers.dev';

describe('withApiBase', () => {
  it('moves only /api/ paths to the Worker origin', () => {
    expect(withApiBase('/api/auth/me', BASE)).toBe(`${BASE}/api/auth/me`);
    expect(withApiBase('/maps/places.json', BASE)).toBe(`${BASE}/maps/places.json`);
    expect(withApiBase('/api/public/content/helplines?x=1', BASE)).toBe(
      `${BASE}/api/public/content/helplines?x=1`,
    );
  });

  it('leaves everything else alone', () => {
    for (const other of [
      '/assets/a.js',
      'https://example.com/api/x',
      '//evil.test/api/x',
      '/apix',
      'api/x',
    ]) {
      expect(withApiBase(other, BASE)).toBe(other);
    }
  });

  it('does nothing without a base', () => {
    expect(withApiBase('/api/x', '')).toBe('/api/x');
  });
});

describe('installApiBase', () => {
  it('wraps fetch in the native build', async () => {
    const inner = vi.fn(() => Promise.resolve(new Response('ok')));
    const target = { fetch: inner as unknown as typeof fetch };
    installApiBase(target, BASE, true);
    await target.fetch('/api/auth/me', { method: 'GET' });
    expect(inner).toHaveBeenCalledWith(`${BASE}/api/auth/me`, { method: 'GET' });
  });

  it('keeps Request objects and absolute URLs unchanged', async () => {
    const inner = vi.fn(() => Promise.resolve(new Response('ok')));
    const target = { fetch: inner as unknown as typeof fetch };
    installApiBase(target, BASE, true);
    const request = new Request('https://example.com/a');
    await target.fetch(request);
    expect(inner).toHaveBeenCalledWith(request, undefined);
  });

  it('leaves fetch untouched in the web build', () => {
    const inner = vi.fn();
    const target = { fetch: inner as unknown as typeof fetch };
    installApiBase(target, BASE, false);
    expect(target.fetch).toBe(inner);
  });
});
