import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Android shell (ADR 0024, option A). The app is the bundled web build (`npm run build:web:native`),
 * never a remote site: there is no `server.url`, no cleartext traffic and no mixed content.
 * Location rules (ADR 0004) are unchanged: no background location plugin is installed or declared.
 * Network calls go through Capacitor's native HTTP layer so the Worker needs no CORS change
 * (web/src/shared/native/apiBase.ts adds the API origin).
 */
const config: CapacitorConfig = {
  appId: 'in.pushkaramitra.app',
  appName: 'Pushkara Mitra',
  webDir: 'dist/web',
  server: {
    androidScheme: 'https',
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    CapacitorHttp: { enabled: true },
  },
};

export default config;
