import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { nativeApiBase, nativeCsp } from '../../vite.config';

describe('Android build configuration (ADR 0024)', () => {
  it('accepts only an https origin for the API', () => {
    expect(nativeApiBase(undefined)).toMatch(/^https:\/\/[a-z0-9.-]+$/);
    expect(nativeApiBase('https://api.example.org')).toBe('https://api.example.org');
    for (const bad of [
      'http://api.example.org',
      'https://api.example.org/',
      'https://api.example.org/path',
      'https://api.example.org:8443',
      'https://user@api.example.org',
    ]) {
      expect(() => nativeApiBase(bad), bad).toThrow();
    }
  });

  it('has a strict CSP that adds only the API origin', () => {
    const csp = nativeCsp('https://api.example.org');
    expect(csp).toContain("connect-src 'self' https://api.example.org");
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toContain('unsafe-inline');
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).not.toContain('accounts.google.com');
  });

  it('bundles the app: no remote server URL, no cleartext, no mixed content', () => {
    const config = readFileSync('capacitor.config.ts', 'utf8');
    expect(config).not.toMatch(/url\s*:/);
    expect(config).toContain('cleartext: false');
    expect(config).toContain('allowMixedContent: false');
    expect(config).toContain('webContentsDebuggingEnabled: false');
    expect(config).toContain("webDir: 'dist/web'");
  });

  it('declares no background location in the Android manifest', () => {
    const manifest = readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8');
    expect(manifest).not.toMatch(/ACCESS_BACKGROUND_LOCATION|FOREGROUND_SERVICE_LOCATION/);
    expect(manifest).not.toMatch(/ACCESS_FINE_LOCATION|ACCESS_COARSE_LOCATION/);
    expect(manifest).toContain('android:allowBackup="false"');
    expect(manifest).toContain('android:usesCleartextTraffic="false"');
  });
});
