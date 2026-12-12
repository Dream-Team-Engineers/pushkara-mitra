/**
 * Client for POST /api/v1/sos (ADR 0015), used only when the `sosDispatch` flag is on (it is the
 * literal `false` in v1). Sends the category the pilgrim tapped and a one-off request id, nothing
 * else: no location, name, phone number or device detail. Retries a lost or failed attempt with the
 * same id, so the server keeps one report. Reports only what the server said: "notified" means the
 * responder's system accepted the alert, never that help is on the way.
 */
export type SosCategory = 'medical' | 'lost' | 'crowd' | 'other';

export type SosResult =
  | { readonly kind: 'notified' | 'received'; readonly reference: string }
  | { readonly kind: 'failed' };

const SOS_PATH = '/api/v1/sos';
const ATTEMPT_TIMEOUT_MS = 8000;
/** Waits before the second and third attempts. */
const RETRY_WAITS_MS = [1000, 3000] as const;
const REFERENCE = /^[a-z2-7]{26}$/;

export function newRequestId(): string {
  return crypto.randomUUID();
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** One attempt: a result, or null when it is worth trying again. */
async function attempt(
  request: typeof fetch,
  requestId: string,
  category: SosCategory,
): Promise<SosResult | null> {
  let response: Response;
  try {
    response = await request(SOS_PATH, {
      method: 'POST',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ requestId, category }),
      signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
    });
  } catch {
    return null;
  }
  if (response.status === 202) {
    try {
      const body = (await response.json()) as Record<string, unknown> | null;
      const reference = body?.['reference'];
      if (body?.['status'] !== 'received' || typeof reference !== 'string') return null;
      if (!REFERENCE.test(reference)) return null;
      return { kind: body['staffNotified'] === true ? 'notified' : 'received', reference };
    } catch {
      return null;
    }
  }
  // Switched off, not set up, refused or rate limited: trying again will not help. Call 112.
  if (response.status === 404 || response.status === 503 || response.status < 500) {
    return { kind: 'failed' };
  }
  return null;
}

export async function sendSos(
  category: SosCategory,
  requestId: string = newRequestId(),
  request: typeof fetch = (input, init) => fetch(input, init),
  pause: (ms: number) => Promise<void> = wait,
): Promise<SosResult> {
  for (let i = 0; i <= RETRY_WAITS_MS.length; i += 1) {
    const result = await attempt(request, requestId, category);
    if (result !== null) return result;
    const delay = RETRY_WAITS_MS[i];
    if (delay === undefined) break;
    await pause(delay);
  }
  return { kind: 'failed' };
}
