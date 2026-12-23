import { describe, expect, it } from 'vitest';

import type { IInbox } from '../../application/messages/inbox.js';
import { InMemoryInbox } from './in-memory-inbox.js';

const EVENT_ID = '0194a4a4-0000-7000-8000-000000000000';
const OTHER_EVENT_ID = '0194a4a4-0000-7000-8000-000000000001';

// Compile-time conformance: the in-memory adapter implements its port.
const inbox: IInbox = new InMemoryInbox();

describe('InMemoryInbox', () => {
  it('implements the IInbox port', () => {
    expect(inbox).toBeDefined();
  });

  it('gives an id to only one of two simultaneous claims', async () => {
    const fresh = new InMemoryInbox();

    const claims = await Promise.all([fresh.claim(EVENT_ID), fresh.claim(EVENT_ID)]);

    expect(claims).toEqual([{ status: 'claimed' }, { status: 'in-progress' }]);
  });

  it('answers processed once the claim is completed, also when completed twice', async () => {
    const fresh = new InMemoryInbox();

    await fresh.claim(EVENT_ID);
    await fresh.complete(EVENT_ID);
    await expect(fresh.complete(EVENT_ID)).resolves.toBeUndefined();

    await expect(fresh.claim(EVENT_ID)).resolves.toEqual({ status: 'processed', value: undefined });
  });

  it('returns the value completed with the id, and keeps the first one', async () => {
    const fresh = new InMemoryInbox();

    await fresh.claim(EVENT_ID);
    await fresh.complete(EVENT_ID, { orderId: 'order-1' });
    await fresh.complete(EVENT_ID);

    await expect(fresh.claim(EVENT_ID)).resolves.toStrictEqual({ status: 'processed', value: { orderId: 'order-1' } });
  });

  it('can claim a released id again', async () => {
    const fresh = new InMemoryInbox();

    await fresh.claim(EVENT_ID);
    await fresh.release(EVENT_ID);

    await expect(fresh.claim(EVENT_ID)).resolves.toEqual({ status: 'claimed' });
  });

  it('keeps a processed id processed when released', async () => {
    const fresh = new InMemoryInbox();

    await fresh.claim(EVENT_ID);
    await fresh.complete(EVENT_ID);
    await fresh.release(EVENT_ID);

    await expect(fresh.claim(EVENT_ID)).resolves.toEqual({ status: 'processed', value: undefined });
  });

  it('keeps claims independent: one id does not claim another', async () => {
    const fresh = new InMemoryInbox();

    await fresh.claim(EVENT_ID);

    await expect(fresh.claim(OTHER_EVENT_ID)).resolves.toEqual({ status: 'claimed' });
  });
});
