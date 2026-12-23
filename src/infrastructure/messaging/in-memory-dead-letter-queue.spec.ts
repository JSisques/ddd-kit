import { describe, expect, it } from 'vitest';

import { generateIntegrationEvent, type IntegrationEvent } from '../../application/events/integration-event.js';
import type { IDeadLetterMessage, IDeadLetterQueue } from '../../application/messages/dead-letter-queue.js';
import { InMemoryDeadLetterQueue } from './in-memory-dead-letter-queue.js';

const OCCURRED_AT = new Date('2026-01-01T00:00:00Z');

function integrationEvent(name: string): IntegrationEvent {
  return generateIntegrationEvent({ name, occurredAt: OCCURRED_AT, payload: { sku: name } });
}

function deadLetter(overrides: Partial<IDeadLetterMessage> = {}): IDeadLetterMessage {
  return {
    event: integrationEvent('ORDER_PLACED'),
    lastError: new Error('mail server down'),
    attempts: 3,
    ...overrides,
  };
}

// Compile-time conformance: the in-memory adapter implements its port.
const queue: IDeadLetterQueue = new InMemoryDeadLetterQueue();

describe('InMemoryDeadLetterQueue', () => {
  it('reads the messages through a promise, as a queue stored elsewhere has to', async () => {
    const pending = queue.readAll();

    expect(pending).toBeInstanceOf(Promise);
    await expect(pending).resolves.toEqual([]);
  });

  it('resolves when it records a message that ran out of attempts', async () => {
    await expect(queue.record(deadLetter())).resolves.toBeUndefined();
  });

  it('stores the message, the last error and the number of attempts', async () => {
    const inMemory = new InMemoryDeadLetterQueue();
    const message = deadLetter();

    await inMemory.record(message);

    const [recorded] = await inMemory.readAll();
    expect(await inMemory.readAll()).toHaveLength(1);
    expect(recorded).toMatchObject(message);
    expect(recorded?.event).toBe(message.event);
    expect(recorded?.lastError).toBe(message.lastError);
  });

  it('records messages in record order, each exactly once', async () => {
    const inMemory = new InMemoryDeadLetterQueue();
    const first = deadLetter({ event: integrationEvent('ORDER_PLACED') });
    const second = deadLetter({ event: integrationEvent('ORDER_CANCELLED'), attempts: 5 });

    await inMemory.record(first);
    await inMemory.record(second);

    expect(await inMemory.readAll()).toMatchObject([first, second]);
  });

  it('hands out a snapshot: later records do not change an earlier one', async () => {
    const inMemory = new InMemoryDeadLetterQueue();
    await inMemory.record(deadLetter());
    const snapshot = await inMemory.readAll();

    await inMemory.record(deadLetter({ event: integrationEvent('ORDER_CANCELLED') }));

    expect(snapshot).toHaveLength(1);
    expect(await inMemory.readAll()).toHaveLength(2);
  });

  it('gives each entry its own id and the time it was recorded', async () => {
    let now = new Date('2026-01-02T10:00:00Z');
    const inMemory = new InMemoryDeadLetterQueue({ now: () => now });
    const message = deadLetter();

    await inMemory.record(message);
    now = new Date('2026-01-02T11:00:00Z');
    await inMemory.record(message);

    const [first, second] = await inMemory.readAll();
    expect(first?.id).toEqual(expect.any(String));
    expect(second?.id).not.toBe(first?.id);
    expect(first?.recordedAt).toEqual(new Date('2026-01-02T10:00:00Z'));
    expect(second?.recordedAt).toEqual(new Date('2026-01-02T11:00:00Z'));
  });

  it('removes only the entry with the given id, keeping the others and the earlier snapshots', async () => {
    const inMemory = new InMemoryDeadLetterQueue();
    await inMemory.record(deadLetter({ event: integrationEvent('ORDER_PLACED') }));
    await inMemory.record(deadLetter({ event: integrationEvent('ORDER_CANCELLED') }));
    const snapshot = await inMemory.readAll();

    await inMemory.remove(snapshot[0]!.id);

    expect(await inMemory.readAll()).toEqual([snapshot[1]]);
    expect(snapshot).toHaveLength(2);
  });

  it('changes nothing when it removes an unknown id', async () => {
    const inMemory = new InMemoryDeadLetterQueue();
    await inMemory.record(deadLetter());
    const before = await inMemory.readAll();

    await expect(inMemory.remove('unknown')).resolves.toBeUndefined();

    expect(await inMemory.readAll()).toEqual(before);
  });

  it('preserves a failure that is not an Error, so no failure is swallowed', async () => {
    const inMemory = new InMemoryDeadLetterQueue();
    const message = deadLetter({ lastError: 'mail server down' });

    await inMemory.record(message);

    expect((await inMemory.readAll())[0]?.lastError).toBe('mail server down');
  });

  it('rejects an attempts count that is not an integer >= 1 and records nothing', async () => {
    const inMemory = new InMemoryDeadLetterQueue();
    const invalidAttempts: unknown[] = [0, -1, 1.5, Number.NaN, '3', undefined];

    for (const attempts of invalidAttempts) {
      const message = { ...deadLetter(), attempts } as IDeadLetterMessage;
      await expect(inMemory.record(message)).rejects.toThrow('attempts to be an integer >= 1');
    }

    expect(await inMemory.readAll()).toHaveLength(0);
  });

  it.each([undefined, null])('rejects a message whose event is %s and records nothing', async (event) => {
    const inMemory = new InMemoryDeadLetterQueue();
    const message = { ...deadLetter(), event } as unknown as IDeadLetterMessage;

    await expect(inMemory.record(message)).rejects.toThrow('a message with an integration event');

    expect(await inMemory.readAll()).toHaveLength(0);
  });
});