/**
 * Security headers applied to every response.
 * Geolocation is denied by default; features that need it must opt in explicitly in a reviewed change.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  'upgrade-insecure-requests',
].join('; ');

/**
 * Where Google sign-in is switched on, the page may load Google's sign-in script and button frame
 * (https://accounts.google.com/gsi/), and the sign-in popup must keep its link to the page
 * (same-origin-allow-popups). Nothing else is loosened, and this applies only when GOOGLE_CLIENT_ID is set.
 */
export const CONTENT_SECURITY_POLICY_GOOGLE = [
  "default-src 'none'",
  "script-src 'self' https://accounts.google.com/gsi/client",
  // Google's sign-in button injects an inline <style> block into the page; without 'unsafe-inline' it
  // renders as a giant logo (checked on staging 2026-11-15). Styles only: scripts stay strict.
  "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self' https://accounts.google.com/gsi/",
  'frame-src https://accounts.google.com/gsi/',
  "manifest-src 'self'",
  "worker-src 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  'upgrade-insecure-requests',
].join('; ');

export const PERMISSIONS_POLICY = [
  'geolocation=()',
  'camera=()',
  'microphone=()',
  'payment=()',
  'usb=()',
  'interest-cohort=()',
].join(', ');

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy': CONTENT_SECURITY_POLICY,
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': PERMISSIONS_POLICY,
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

/** Same policy, but this site's own pages may ask for the device position (map screen, after a tap). */
export const PERMISSIONS_POLICY_DEVICE_LOCATION = PERMISSIONS_POLICY.replace(
  'geolocation=()',
  'geolocation=(self)',
);

export function withSecurityHeaders(
  response: Response,
  googleSignIn = false,
  deviceLocation = false,
  youtubeEnabled = false,
): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    headers.set(name, value);
  }
  if (deviceLocation) {
    headers.set('Permissions-Policy', PERMISSIONS_POLICY_DEVICE_LOCATION);
  }
  if (googleSignIn) {
    headers.set('Content-Security-Policy', CONTENT_SECURITY_POLICY_GOOGLE);
    headers.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  }
  if (youtubeEnabled) {
    const baseCsp = headers.get('Content-Security-Policy') ?? CONTENT_SECURITY_POLICY;
    const ytFrame = 'https://www.youtube-nocookie.com';
    const nextCsp = baseCsp.includes('frame-src ')
      ? baseCsp.replace('frame-src ', `frame-src ${ytFrame} `)
      : `${baseCsp}; frame-src ${ytFrame}`;
    headers.set('Content-Security-Policy', nextCsp);
  }
  // A WebSocket upgrade must keep its socket; the headers above still apply.
  if (response.status === 101) {
    return new Response(null, { status: 101, webSocket: response.webSocket, headers });
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
