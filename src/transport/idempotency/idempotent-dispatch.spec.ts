import { describe, expect, it, vi } from 'vitest';
import type { IInbox, InboxClaim } from '../../application/messages/inbox.js';
import { MessageInProgressException } from '../../application/messages/message-in-progress.exception.js';
import { ErrorStatusRegistry } from '../errors/error-status-registry.js';
import { IdempotencyKeyReusedException } from './idempotency-key-reused.exception.js';
import { dispatchIdempotently, type IIdempotencyScope, type RequestHeaders } from './idempotent-dispatch.js';

/** Minimal in-memory inbox: transport may not import infrastructure, so the spec keeps its own. */
class FakeInbox implements IInbox {
  readonly claimed = new Map<string, string>();
  private claims = 0;
  readonly processed = new Map<string, unknown>();

  async claim(id: string): Promise<InboxClaim> {
    if (this.processed.has(id)) return { status: 'processed', value: this.processed.get(id) };
    if (this.claimed.has(id)) return { status: 'in-progress' };
    const token = `token-${++this.claims}`;
    this.claimed.set(id, token);
    return { status: 'claimed', token };
  }

  async complete(id: string, token: string, value?: unknown): Promise<void> {
    if (this.claimed.get(id) !== token) return;
    this.claimed.delete(id);
    this.processed.set(id, value);
  }

  async release(id: string, token: string): Promise<void> {
    if (this.claimed.get(id) === token) this.claimed.delete(id);
  }

  async prune(): Promise<number> {
    return 0;
  }
}

const SCOPE = { operation: 'PlaceOrder', userId: 'user-1', tenantId: 'tenant-1' };

const PAYLOAD = { sku: 'sku-1', email: 'ana@example.com' };

function run<T>(
  headers: RequestHeaders,
  inbox: IInbox,
  dispatch: () => Promise<T>,
  scope: IIdempotencyScope = SCOPE,
  payload: unknown = PAYLOAD,
) {
  return dispatchIdempotently({ headers, inbox, scope, payload, dispatch });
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

  it('dispatches on the first use of a key and completes the claim', async () => {
    const inbox = new FakeInbox();
    const dispatch = vi.fn(async () => 'order-1');

    const result = await run({ 'Idempotency-Key': 'key-1' }, inbox, dispatch);

    expect(result).toEqual({ dispatched: true, result: 'order-1' });
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect([...inbox.processed.keys()]).toEqual(['["idempotency-key","PlaceOrder","user-1","tenant-1","key-1"]']);
  });

  it('does not dispatch again when the same key arrives a second time', async () => {
    const inbox = new FakeInbox();
    const dispatch = vi.fn(async () => 'order-1');

    const first = await run({ 'Idempotency-Key': 'key-1' }, inbox, dispatch);
    const second = await run({ 'Idempotency-Key': 'key-1' }, inbox, dispatch);

    expect(first).toEqual({ dispatched: true, result: 'order-1' });
    expect(second).toEqual({ dispatched: false, result: 'order-1' });
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it('looks the header up case-insensitively, whatever casing or list form it arrives in', async () => {
    const inbox = new FakeInbox();
    const dispatch = vi.fn(async () => 'order-1');

    const first = await run({ 'idempotency-key': ['key-1'] }, inbox, dispatch);
    const second = await run({ 'IDEMPOTENCY-KEY': 'key-1' }, inbox, dispatch);
    const third = await run({ 'Idempotency-Key': 'key-1' }, inbox, dispatch);

    expect(first).toEqual({ dispatched: true, result: 'order-1' });
    expect(second).toEqual({ dispatched: false, result: 'order-1' });
    expect(third).toEqual({ dispatched: false, result: 'order-1' });
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it('releases the key when dispatch fails, so a retry runs the command again', async () => {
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
    inbox.processed.set(eventId, undefined);
    const dispatch = vi.fn(async () => 'order-1');

    const result = await run({ 'Idempotency-Key': eventId }, inbox, dispatch);

    expect(result).toEqual({ dispatched: true, result: 'order-1' });
  });

  it('runs the command once for two simultaneous requests and rejects the other with a 409', async () => {
    const inbox = new FakeInbox();
    let finish = (): void => {};
    const running = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const dispatch = vi.fn(async () => {
      await running;
      return 'order-1';
    });

    const requests = [
      run({ 'Idempotency-Key': 'key-1' }, inbox, dispatch),
      run({ 'Idempotency-Key': 'key-1' }, inbox, dispatch),
    ];
    // Keeps the command running until one request gives up, so the two really overlap.
    await Promise.race(requests).catch(finish);
    const settled = await Promise.allSettled(requests);

    expect(settled).toEqual(
      expect.arrayContaining([
        { status: 'fulfilled', value: { dispatched: true, result: 'order-1' } },
        { status: 'rejected', reason: expect.objectContaining({ code: MessageInProgressException.CODE }) },
      ]),
    );
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(new ErrorStatusRegistry().statusOf(MessageInProgressException.CODE)).toBe(409);
  });

  it('does not leak the scope or the key in the in-progress message', async () => {
    const inbox = new FakeInbox();
    let message = '';

    await run({ 'Idempotency-Key': 'secret-key' }, inbox, async () => {
      message = await run({ 'Idempotency-Key': 'secret-key' }, inbox, async () => 'no').then(
        () => '',
        (error: unknown) => (error as Error).message,
      );
    });

    expect(message).toBe('A request with this Idempotency-Key is still being processed');
  });

  it('propagates a failing complete and does not release, so a retry does not run the command again', async () => {
    const inbox = new FakeInbox();
    const failure = new Error('inbox write failed');
    vi.spyOn(inbox, 'complete').mockRejectedValue(failure);
    const release = vi.spyOn(inbox, 'release');
    const dispatch = vi.fn(async () => 'order-1');

    await expect(run({ 'Idempotency-Key': 'key-1' }, inbox, dispatch)).rejects.toBe(failure);
    await expect(run({ 'Idempotency-Key': 'key-1' }, inbox, dispatch)).rejects.toBeInstanceOf(
      MessageInProgressException,
    );

    expect(release).not.toHaveBeenCalled();
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it('rejects with the command error and reports the one of the release when both fail', async () => {
    const inbox = new FakeInbox();
    const releaseFailure = new Error('release failed');
    vi.spyOn(inbox, 'release').mockRejectedValue(releaseFailure);
    const failure = new Error('boom');
    const onReleaseError = vi.fn();

    await expect(
      dispatchIdempotently({
        headers: { 'Idempotency-Key': 'key-1' },
        inbox,
        scope: SCOPE,
        payload: PAYLOAD,
        dispatch: async () => {
          throw failure;
        },
        onReleaseError,
      }),
    ).rejects.toBe(failure);

    expect(onReleaseError.mock.calls).toEqual([
      [releaseFailure, '["idempotency-key","PlaceOrder","user-1","tenant-1","key-1"]'],
    ]);
  });

  it('returns the original result on a replay, also after the inbox serialized it', async () => {
    const inbox = new FakeInbox();
    const complete = inbox.complete.bind(inbox);
    vi.spyOn(inbox, 'complete').mockImplementation((id, token, value) =>
      complete(id, token, JSON.parse(JSON.stringify(value))),
    );
    const dispatch = vi.fn(async () => ({ orderId: 'order-1', lines: 2 }));

    await run({ 'Idempotency-Key': 'key-1' }, inbox, dispatch);
    const replay = await run({ 'Idempotency-Key': 'key-1' }, inbox, dispatch, SCOPE, { ...PAYLOAD });

    expect(replay).toEqual({ dispatched: false, result: { orderId: 'order-1', lines: 2 } });
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it('rejects the same key with another payload with a 422 and keeps the first result', async () => {
    const inbox = new FakeInbox();
    const dispatch = vi.fn(async () => 'order-1');
    const headers = { 'Idempotency-Key': 'key-1' };

    await run(headers, inbox, dispatch);
    const stored = [...inbox.processed];

    await expect(run(headers, inbox, dispatch, SCOPE, { sku: 'sku-2' })).rejects.toMatchObject({
      code: IdempotencyKeyReusedException.CODE,
      message: 'This Idempotency-Key was already used with another payload',
    });
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect([...inbox.processed]).toEqual(stored);
    await expect(run(headers, inbox, dispatch)).resolves.toEqual({ dispatched: false, result: 'order-1' });
    expect(new ErrorStatusRegistry().statusOf(IdempotencyKeyReusedException.CODE)).toBe(422);
  });

  it.each([
    ['a Map', { items: new Map([['a', 1]]) }],
    ['a Set', { items: new Set(['a']) }],
    ['NaN', { items: [{ quantity: Number.NaN }] }],
    ['an infinite number', Number.POSITIVE_INFINITY],
  ])('rejects a payload with %s, which JSON cannot tell apart, before it claims the key', async (_name, payload) => {
    const inbox = new FakeInbox();
    const dispatch = vi.fn(async () => 'order-1');

    await expect(run({ 'Idempotency-Key': 'key-1' }, inbox, dispatch, SCOPE, payload)).rejects.toThrow(TypeError);

    expect(dispatch).not.toHaveBeenCalled();
    expect(inbox.claimed.size).toBe(0);
    expect(inbox.processed.size).toBe(0);
  });

  it('takes an undefined property for a missing one, and a Date for its ISO string', async () => {
    const inbox = new FakeInbox();
    const dispatch = vi.fn(async () => 'order-1');
    const headers = { 'Idempotency-Key': 'key-1' };
    const at = '2026-01-01T00:00:00.000Z';

    await run(headers, inbox, dispatch, SCOPE, { at: new Date(at), note: undefined });

    await expect(run(headers, inbox, dispatch, SCOPE, { at })).resolves.toEqual({
      dispatched: false,
      result: 'order-1',
    });
  });

  it('stores the SHA-256 of the payload JSON, not the payload', async () => {
    const inbox = new FakeInbox();

    await run({ 'Idempotency-Key': 'key-1' }, inbox, async () => 'order-1', SCOPE, 'abc');

    expect([...inbox.processed.values()]).toEqual([
      // SHA-256 of the five characters "abc", quotes included.
      { fingerprint: '6cc43f858fbb763301637b5af970e2a46b46f461f27e5a0f41e009c59b827b25', result: 'order-1' },
    ]);
  });
});
