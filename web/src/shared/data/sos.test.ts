import { describe, expect, it } from 'vitest';
import { sendSos } from './sos';

const REF = 'abcdefghijklmnopqrstuvwxyz';
const noPause = () => Promise.resolve();

function replies(...answers: (Response | Error)[]): {
  request: typeof fetch;
  bodies: string[];
} {
  const bodies: string[] = [];
  const request: typeof fetch = (_input, init) => {
    bodies.push(init?.body as string);
    const next = answers.shift();
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next ?? new Response());
  };
  return { request, bodies };
}

describe('SOS client', () => {
  it('sends only the category and the request id', async () => {
    const { request, bodies } = replies(
      Response.json({ status: 'received', reference: REF, staffNotified: true }, { status: 202 }),
    );
    expect(await sendSos('medical', 'req-00000001', request, noPause)).toEqual({
      kind: 'notified',
      reference: REF,
    });
    expect(JSON.parse(bodies[0] ?? '')).toEqual({ requestId: 'req-00000001', category: 'medical' });
  });

  it('says "received" when the server kept it but staff were not reached', async () => {
    const { request } = replies(
      Response.json({ status: 'received', reference: REF, staffNotified: false }, { status: 202 }),
    );
    expect(await sendSos('lost', 'req-00000002', request, noPause)).toEqual({
      kind: 'received',
      reference: REF,
    });
  });

  it('retries a lost attempt with the same id, then gives up', async () => {
    const { request, bodies } = replies(
      new Error('offline'),
      new Response('busy', { status: 502 }),
      Response.json({ status: 'received', reference: REF, staffNotified: true }, { status: 202 }),
    );
    expect((await sendSos('crowd', 'req-00000003', request, noPause)).kind).toBe('notified');
    expect(new Set(bodies).size).toBe(1);
    const down = replies(new Error('a'), new Error('b'), new Error('c'), new Error('d'));
    expect(await sendSos('crowd', 'req-00000004', down.request, noPause)).toEqual({
      kind: 'failed',
    });
    expect(down.bodies).toHaveLength(3);
  });

  it('does not retry when SOS is off, not set up or refused', async () => {
    for (const status of [404, 503, 429, 400]) {
      const { request, bodies } = replies(new Response(null, { status }));
      expect(await sendSos('other', 'req-00000005', request, noPause)).toEqual({ kind: 'failed' });
      expect(bodies).toHaveLength(1);
    }
  });

  it('never trusts a malformed reply', async () => {
    const { request } = replies(
      Response.json({ status: 'confirmed', reference: REF }, { status: 202 }),
      Response.json({ status: 'received', reference: '<b>' }, { status: 202 }),
      new Response('not json', { status: 202 }),
    );
    expect(await sendSos('other', 'req-00000006', request, noPause)).toEqual({ kind: 'failed' });
  });
});
