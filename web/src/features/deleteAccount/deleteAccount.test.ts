import { describe, expect, it } from 'vitest';
import { deleteAccount, user } from '../../shared/auth/google';

const signedIn = { name: 'Lakshmi', email: '' };
const answer = (status: number) => () => Promise.resolve(new Response(null, { status }));

describe('deleteAccount', () => {
  it('calls the erase route and signs out only when the server confirms', async () => {
    user.value = signedIn;
    const calls: [unknown, RequestInit | undefined][] = [];
    const result = await deleteAccount((input, init) => {
      calls.push([input, init]);
      return Promise.resolve(new Response('{}', { status: 200 }));
    });
    expect(result).toBe('done');
    expect(calls).toHaveLength(1);
    expect(calls[0]?.[0]).toBe('/api/v1/me');
    expect(calls[0]?.[1]?.method).toBe('DELETE');
    expect(user.value).toBeNull();
  });

  it.each([403, 500, 503])('reports failure and stays signed in on %i', async (status) => {
    user.value = signedIn;
    expect(await deleteAccount(answer(status))).toBe('failed');
    expect(user.value).toEqual(signedIn);
  });

  it('reports failure when offline', async () => {
    user.value = signedIn;
    expect(await deleteAccount(() => Promise.reject(new TypeError('offline')))).toBe('failed');
    expect(user.value).toEqual(signedIn);
  });

  it('asks for a new sign-in when the session has expired', async () => {
    user.value = signedIn;
    expect(await deleteAccount(answer(401))).toBe('signInAgain');
    expect(user.value).toBeNull();
  });
});
