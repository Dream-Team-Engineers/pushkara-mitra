const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567';

/** Opaque random id: 128 bits as 26 base32 characters. Never sequential, never derived from a person. */
export function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32.charAt((value >>> (bits - 5)) & 31);
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32.charAt((value << (5 - bits)) & 31);
  return out;
}

/** SHA-256 hex. Stored in place of session ids, join codes and client request ids. */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * The group's one join code. It stays the same unless the leader replaces it (plan of 2026-12-03).
 * Derived from the group id with a server secret (HMAC-SHA-256), so it is never stored: D1 keeps only
 * its hash in `invitation`, and any member can be shown it again. Alphabet without look-alikes, about 40 bits.
 */
export async function groupJoinCode(secret: string, groupId: string, version = 0): Promise<string> {
  // Version 0 keeps the codes already handed out; each replacement by the leader counts up.
  const message = version === 0 ? groupId : `${groupId}|${String(version)}`;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(`join-code.v2|${secret}`),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message)),
  );
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return [...mac.slice(0, 8)].map((b) => alphabet[b % alphabet.length]).join('');
}

/**
 * A room's share code (ADR 0025): "R" and seven letters or digits from the same alphabet as group
 * join codes (no I, L, O, 0 or 1), drawn uniformly. The R tells it apart from a group code.
 */
export function roomCode(): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const limit = 256 - (256 % alphabet.length); // reject the top few values so every letter is equally likely
  let out = 'R';
  while (out.length < 8) {
    for (const byte of crypto.getRandomValues(new Uint8Array(16))) {
      const letter = alphabet[byte % alphabet.length];
      if (byte < limit && out.length < 8 && letter !== undefined) out += letter;
    }
  }
  return out;
}
