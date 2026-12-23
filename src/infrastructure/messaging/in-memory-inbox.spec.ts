import { describe, expect, it } from 'vitest';

import type { IInbox } from '../../application/messages/inbox.js';
import { InMemoryInbox } from './in-memory-inbox.js';

const EVENT_ID = '0194a4a4-0000-7000-8000-000000000000';
const OTHER_EVENT_ID = '0194a4a4-0000-7000-8000-000000000001';

// Compile-time conformance: the in-memory adapter implements its port.
const inbox: IInbox = new InMemoryInbox();

/** Claims `id`, which must be free, and returns the token of the claim. */
async function claimToken(target: IInbox, id: string): Promise<string> {
  const claim = await target.claim(id);
  if (claim.status !== 'claimed') throw new Error(`Expected ${id} to be free, but it is ${claim.status}`);
  return claim.token;
}

describe('InMemoryInbox', () => {
  it('implements the IInbox port', () => {
    expect(inbox).toBeDefined();
  });

  it('gives an id to only one of two simultaneous claims', async () => {
    const fresh = new InMemoryInbox();

    const claims = await Promise.all([fresh.claim(EVENT_ID), fresh.claim(EVENT_ID)]);

    expect(claims).toEqual([{ status: 'claimed', token: expect.any(String) }, { status: 'in-progress' }]);
  });

  it('answers processed once the claim is completed, also when completed twice', async () => {
    const fresh = new InMemoryInbox();

    const token = await claimToken(fresh, EVENT_ID);
    await fresh.complete(EVENT_ID, token);
    await expect(fresh.complete(EVENT_ID, token)).resolves.toBeUndefined();

    await expect(fresh.claim(EVENT_ID)).resolves.toEqual({ status: 'processed', value: undefined });
  });

  it('returns the value completed with the id, and keeps the first one', async () => {
    const fresh = new InMemoryInbox();

    const token = await claimToken(fresh, EVENT_ID);
    await fresh.complete(EVENT_ID, token, { orderId: 'order-1' });
    await fresh.complete(EVENT_ID, token);

    await expect(fresh.claim(EVENT_ID)).resolves.toStrictEqual({ status: 'processed', value: { orderId: 'order-1' } });
  });

  it('keeps its own copy of the value: a change on either side does not reach it', async () => {
    const fresh = new InMemoryInbox();
    const value = { lines: [{ sku: 'sku-1' }] };
    await fresh.complete(EVENT_ID, await claimToken(fresh, EVENT_ID), value);

    value.lines[0]!.sku = 'changed by the first caller';
    const replay = await fresh.claim(EVENT_ID);
    expect(replay).toEqual({ status: 'processed', value: { lines: [{ sku: 'sku-1' }] } });

    (replay as { value: typeof value }).value.lines[0]!.sku = 'changed by a replay';
    await expect(fresh.claim(EVENT_ID)).resolves.toEqual({
      status: 'processed',
      value: { lines: [{ sku: 'sku-1' }] },
    });
  });

  it('rejects a value it cannot copy and keeps the claim', async () => {
    const fresh = new InMemoryInbox();
    const token = await claimToken(fresh, EVENT_ID);

    await expect(fresh.complete(EVENT_ID, token, { run: () => 'work' })).rejects.toMatchObject({
      name: 'DataCloneError',
    });

    await expect(fresh.claim(EVENT_ID)).resolves.toEqual({ status: 'in-progress' });
  });

  it('can claim a released id again', async () => {
    const fresh = new InMemoryInbox();

    await fresh.release(EVENT_ID, await claimToken(fresh, EVENT_ID));

    await expect(fresh.claim(EVENT_ID)).resolves.toEqual({ status: 'claimed', token: expect.any(String) });
  });

  it('keeps a processed id processed when released', async () => {
    const fresh = new InMemoryInbox();

    const token = await claimToken(fresh, EVENT_ID);
    await fresh.complete(EVENT_ID, token);
    await fresh.release(EVENT_ID, token);

    await expect(fresh.claim(EVENT_ID)).resolves.toEqual({ status: 'processed', value: undefined });
  });

  it('ignores the token of an earlier claim, on release and on complete', async () => {
    const fresh = new InMemoryInbox();
    const stale = await claimToken(fresh, EVENT_ID);
    await fresh.release(EVENT_ID, stale);
    const current = await claimToken(fresh, EVENT_ID);

    await fresh.release(EVENT_ID, stale);
    await expect(fresh.claim(EVENT_ID)).resolves.toEqual({ status: 'in-progress' });
    await fresh.complete(EVENT_ID, stale, 'stale');
    await expect(fresh.claim(EVENT_ID)).resolves.toEqual({ status: 'in-progress' });

    await fresh.complete(EVENT_ID, current, 'current');
    await expect(fresh.claim(EVENT_ID)).resolves.toEqual({ status: 'processed', value: 'current' });
  });

  it('keeps claims independent: one id does not claim another', async () => {
    const fresh = new InMemoryInbox();

    await fresh.claim(EVENT_ID);

    await expect(fresh.claim(OTHER_EVENT_ID)).resolves.toEqual({ status: 'claimed', token: expect.any(String) });
  });
});
