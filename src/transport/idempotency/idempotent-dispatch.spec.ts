import { describe, expect, it, vi } from 'vitest';
import type { IInbox } from '../../application/messages/inbox.js';
import { dispatchIdempotently, type IIdempotencyScope, type RequestHeaders } from './idempotent-dispatch.js';

/** Minimal in-memory inbox: transport may not import infrastructure, so the spec keeps its own. */
class FakeInbox implements IInbox {
  readonly processed = new Set<string>();

  async isProcessed(eventId: string): Promise<boolean> {
    return this.processed.has(eventId);
  }

  async markProcessed(eventId: string): Promise<void> {
    this.processed.add(eventId);
  }
}

const SCOPE = { operation: 'PlaceOrder', userId: 'user-1', tenantId: 'tenant-1' };

function run<T>(headers: RequestHeaders, inbox: IInbox, dispatch: () => Promise<T>, scope: IIdempotencyScope = SCOPE) {
  return dispatchIdempotently({ headers, inbox, scope, dispatch });
}

describe('dispatchIdempotently', () => {
  it('dispatches normally when the request carries no Idempotency-Key header', async () => {
    const inbox = new FakeInbox();
    const dispatch = vi.fn(async () => 'order-1');

    const result = await run({ 'content-type': 'application/json' }, inbox, dispatch);

    expect(result).toEqual({ dispatched: true, result: 'order-1' });
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(inbox.processed.size).toBe(0);
  });

  it('dispatches on the first use of a key and marks it processed', async () => {
    const inbox = new FakeInbox();
    const dispatch = vi.fn(async () => 'order-1');

    const result = await run({ 'Idempotency-Key': 'key-1' }, inbox, dispatch);

    expect(result).toEqual({ dispatched: true, result: 'order-1' });
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect([...inbox.processed]).toEqual(['["idempotency-key","PlaceOrder","user-1","tenant-1","key-1"]']);
  });

  it('does not dispatch again when the same key arrives a second time', async () => {
    const inbox = new FakeInbox();
    const dispatch = vi.fn(async () => 'order-1');

    const first = await run({ 'Idempotency-Key': 'key-1' }, inbox, dispatch);
    const second = await run({ 'Idempotency-Key': 'key-1' }, inbox, dispatch);

    expect(first).toEqual({ dispatched: true, result: 'order-1' });
    expect(second).toEqual({ dispatched: false });
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it('looks the header up case-insensitively, whatever casing or list form it arrives in', async () => {
    const inbox = new FakeInbox();
    const dispatch = vi.fn(async () => 'order-1');

    const first = await run({ 'idempotency-key': ['key-1'] }, inbox, dispatch);
    const second = await run({ 'IDEMPOTENCY-KEY': 'key-1' }, inbox, dispatch);
    const third = await run({ 'Idempotency-Key': 'key-1' }, inbox, dispatch);

    expect(first).toEqual({ dispatched: true, result: 'order-1' });
    expect(second).toEqual({ dispatched: false });
    expect(third).toEqual({ dispatched: false });
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it('leaves the key unmarked when dispatch fails, so a retry runs the command again', async () => {
    const inbox = new FakeInbox();
    const failure = new Error('boom');
    const dispatch = vi.fn(async (): Promise<string> => {
      throw failure;
    });

    await expect(run({ 'Idempotency-Key': 'key-1' }, inbox, dispatch)).rejects.toBe(failure);
    expect(inbox.processed.size).toBe(0);

    dispatch.mockResolvedValueOnce('order-1');
    const retry = await run({ 'Idempotency-Key': 'key-1' }, inbox, dispatch);

    expect(retry).toEqual({ dispatched: true, result: 'order-1' });
    expect(dispatch).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['operation', { ...SCOPE, operation: 'CancelOrder' }],
    ['user', { ...SCOPE, userId: 'user-2' }],
    ['anonymous user', { ...SCOPE, userId: null }],
    ['tenant', { ...SCOPE, tenantId: 'tenant-2' }],
    ['no tenant', { ...SCOPE, tenantId: null }],
  ])('runs a repeated key again under another %s', async (_name, scope) => {
    const inbox = new FakeInbox();
    const dispatch = vi.fn(async () => 'order-1');

    await run({ 'Idempotency-Key': '1' }, inbox, dispatch);
    const other = await run({ 'Idempotency-Key': '1' }, inbox, dispatch, scope);

    expect(other).toEqual({ dispatched: true, result: 'order-1' });
    expect(dispatch).toHaveBeenCalledTimes(2);
  });

  it('does not confuse scope parts that contain delimiters', async () => {
    const inbox = new FakeInbox();
    const dispatch = vi.fn(async () => 'order-1');

    await run({ 'Idempotency-Key': 'c' }, inbox, dispatch, { operation: 'a', userId: 'b","x', tenantId: null });
    await run({ 'Idempotency-Key': 'c' }, inbox, dispatch, { operation: 'a","b', userId: 'x', tenantId: null });

    expect(dispatch).toHaveBeenCalledTimes(2);
  });

  it('runs a command whose key equals an event id already in the inbox', async () => {
    const inbox = new FakeInbox();
    const eventId = '0194a4a4-0000-7000-8000-000000000000';
    await inbox.markProcessed(eventId);
    const dispatch = vi.fn(async () => 'order-1');

    const result = await run({ 'Idempotency-Key': eventId }, inbox, dispatch);

    expect(result).toEqual({ dispatched: true, result: 'order-1' });
  });
});
