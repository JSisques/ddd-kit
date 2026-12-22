import { describe, expect, it } from 'vitest';

import { generateIntegrationEvent, type IntegrationEvent } from '../../application/events/integration-event.js';
import { InMemoryDeadLetterQueue } from './in-memory-dead-letter-queue.js';
import { InMemoryOutbox } from './in-memory-outbox.js';
import { InMemoryUnitOfWork } from '../persistence/in-memory-unit-of-work.js';
import { OutboxRelay } from './outbox-relay.js';
import { RetryPolicy } from './retry-policy.js';
import type { IMessagePublisher } from '../../application/messages/message-publisher.js';
import { MessageRejectedException } from '../../application/messages/message-rejected.exception.js';
import { CircuitBreaker, CircuitOpenException } from '../resilience/circuit-breaker.js';

const OCCURRED_AT = new Date('2026-01-01T00:00:00Z');

function integrationEvent(name: string): IntegrationEvent {
  return generateIntegrationEvent({ name, occurredAt: OCCURRED_AT, payload: { sku: name } });
}

/** Publisher that records what it was asked to publish and runs a per-test behavior on each publish. */
class StubPublisher implements IMessagePublisher {
  readonly published: IntegrationEvent[] = [];

  constructor(private readonly onPublish: (attempt: number) => void = () => undefined) {}

  async publish(event: IntegrationEvent): Promise<void> {
    this.published.push(event);
    this.onPublish(this.published.length);
  }
}

/** Retry policy with zero jitter and a sleep that records delays instead of waiting: no real timers. */
function deterministicRetryPolicy(maxAttempts: number, sleep: (delayMs: number) => Promise<void>): RetryPolicy {
  return new RetryPolicy({ maxAttempts, baseDelayMs: 100, maxDelayMs: 10_000, jitterRatio: 0, sleep });
}

async function appendEntries(count: number, outbox: InMemoryOutbox, uow: InMemoryUnitOfWork): Promise<void> {
  await uow.run(async () => {
    for (let index = 1; index <= count; index += 1) {
      await outbox.append(integrationEvent(`ORDER_PLACED_${index}`));
    }
  });
}

describe('OutboxRelay', () => {
  it('publishes each pending entry and marks it sent on success', async () => {
    const uow = new InMemoryUnitOfWork();
    const outbox = new InMemoryOutbox(uow);
    const publisher = new StubPublisher();
    const dlq = new InMemoryDeadLetterQueue();
    const relay = new OutboxRelay(outbox, publisher, deterministicRetryPolicy(3, async () => undefined), dlq);
    await appendEntries(1, outbox, uow);

    await relay.relay();

    expect(publisher.published.map((event) => event.name)).toEqual(['ORDER_PLACED_1']);
    expect(await outbox.readPending()).toEqual([]);
    expect(await dlq.readAll()).toEqual([]);
  });

  it('publishes every pending entry in append order', async () => {
    const uow = new InMemoryUnitOfWork();
    const outbox = new InMemoryOutbox(uow);
    const publisher = new StubPublisher();
    const dlq = new InMemoryDeadLetterQueue();
    const relay = new OutboxRelay(outbox, publisher, deterministicRetryPolicy(3, async () => undefined), dlq);
    await appendEntries(3, outbox, uow);

    await relay.relay();

    expect(publisher.published.map((event) => event.name)).toEqual([
      'ORDER_PLACED_1',
      'ORDER_PLACED_2',
      'ORDER_PLACED_3',
    ]);
    expect(await outbox.readPending()).toEqual([]);
  });

  it('retries a transient failure and marks the entry sent once the publisher recovers', async () => {
    const uow = new InMemoryUnitOfWork();
    const outbox = new InMemoryOutbox(uow);
    const transient = new Error('broker down');
    const publisher = new StubPublisher((attempt) => {
      if (attempt === 1) throw transient;
    });
    const dlq = new InMemoryDeadLetterQueue();
    const delays: number[] = [];
    const relay = new OutboxRelay(
      outbox,
      publisher,
      deterministicRetryPolicy(3, async (delayMs) => {
        delays.push(delayMs);
      }),
      dlq,
    );
    await appendEntries(1, outbox, uow);

    await relay.relay();

    expect(publisher.published).toHaveLength(2);
    expect(delays).toEqual([100]);
    expect(await outbox.readPending()).toEqual([]);
    expect(await dlq.readAll()).toEqual([]);
  });

  it('does not republish an entry already marked sent by a previous relay', async () => {
    const uow = new InMemoryUnitOfWork();
    const outbox = new InMemoryOutbox(uow);
    const publisher = new StubPublisher();
    const dlq = new InMemoryDeadLetterQueue();
    const relay = new OutboxRelay(outbox, publisher, deterministicRetryPolicy(3, async () => undefined), dlq);
    await appendEntries(1, outbox, uow);

    await relay.relay();
    await relay.relay();

    expect(publisher.published).toHaveLength(1);
  });

  it('records a rejected message without retrying it, discards the entry and publishes the ones behind it', async () => {
    const uow = new InMemoryUnitOfWork();
    const outbox = new InMemoryOutbox(uow);
    const rejection = new MessageRejectedException('too large');
    const publisher = new StubPublisher((attempt) => {
      if (attempt === 1) throw rejection;
    });
    const dlq = new InMemoryDeadLetterQueue();
    const relay = new OutboxRelay(outbox, publisher, deterministicRetryPolicy(3, async () => undefined), dlq);
    await appendEntries(2, outbox, uow);
    const [first] = await outbox.readPending();

    await expect(relay.relay()).resolves.toBeUndefined();

    expect(publisher.published.map((event) => event.name)).toEqual(['ORDER_PLACED_1', 'ORDER_PLACED_2']);
    expect(await dlq.readAll()).toMatchObject([{ event: first?.event, lastError: rejection, attempts: 1 }]);
    expect((await dlq.readAll())[0]?.lastError).toBe(rejection);
    expect(await outbox.readPending()).toEqual([]);
  });

  it('counts the transient attempts made before the message was rejected', async () => {
    const uow = new InMemoryUnitOfWork();
    const outbox = new InMemoryOutbox(uow);
    const publisher = new StubPublisher((attempt) => {
      throw attempt === 1 ? new Error('broker down') : new MessageRejectedException('too large');
    });
    const dlq = new InMemoryDeadLetterQueue();
    const relay = new OutboxRelay(outbox, publisher, deterministicRetryPolicy(3, async () => undefined), dlq);
    await appendEntries(1, outbox, uow);

    await relay.relay();

    expect((await dlq.readAll()).map((message) => message.attempts)).toEqual([2]);
  });

  it.each([new Error('broker down'), 'broker exploded'])(
    'stops the batch and leaves every entry pending when the publisher keeps failing with %s',
    async (failure) => {
      const uow = new InMemoryUnitOfWork();
      const outbox = new InMemoryOutbox(uow);
      let isDown = true;
      const publisher = new StubPublisher(() => {
        if (isDown) throw failure;
      });
      const dlq = new InMemoryDeadLetterQueue();
      const relay = new OutboxRelay(outbox, publisher, deterministicRetryPolicy(3, async () => undefined), dlq);
      await appendEntries(10, outbox, uow);
      const pending = await outbox.readPending();

      await expect(relay.relay()).rejects.toBe(failure);

      expect(publisher.published.map((event) => event.name)).toEqual(Array(3).fill('ORDER_PLACED_1'));
      expect(await dlq.readAll()).toEqual([]);
      expect(await outbox.readPending()).toEqual(pending);

      isDown = false;
      await relay.relay();

      expect(publisher.published.slice(3)).toEqual(pending.map((entry) => entry.event));
      expect(await outbox.readPending()).toEqual([]);
    },
  );

  it('does not touch the entries published before the outage', async () => {
    const uow = new InMemoryUnitOfWork();
    const outbox = new InMemoryOutbox(uow);
    const failure = new Error('broker down');
    const publisher = new StubPublisher((attempt) => {
      if (attempt > 1) throw failure;
    });
    const dlq = new InMemoryDeadLetterQueue();
    const relay = new OutboxRelay(outbox, publisher, deterministicRetryPolicy(2, async () => undefined), dlq);
    await appendEntries(3, outbox, uow);

    await expect(relay.relay()).rejects.toBe(failure);

    expect((await outbox.readPending()).map((entry) => entry.event.name)).toEqual(['ORDER_PLACED_2', 'ORDER_PLACED_3']);
    expect(await dlq.readAll()).toEqual([]);
  });

  it('leaves every entry pending when a circuit breaker around the publisher opens', async () => {
    const uow = new InMemoryUnitOfWork();
    const outbox = new InMemoryOutbox(uow);
    const broker = new StubPublisher(() => {
      throw new Error('broker down');
    });
    const breaker = new CircuitBreaker({
      failureThreshold: 2,
      windowMs: 1_000,
      cooldownMs: 1_000,
      clock: { now: () => OCCURRED_AT },
    });
    const publisher: IMessagePublisher = { publish: (event) => breaker.execute(() => broker.publish(event)) };
    const dlq = new InMemoryDeadLetterQueue();
    const relay = new OutboxRelay(outbox, publisher, deterministicRetryPolicy(3, async () => undefined), dlq);
    await appendEntries(10, outbox, uow);

    await expect(relay.relay()).rejects.toBeInstanceOf(CircuitOpenException);

    expect(broker.published).toHaveLength(2);
    expect(await dlq.readAll()).toEqual([]);
    expect(await outbox.readPending()).toHaveLength(10);
  });

  it('propagates a rejected message and leaves the entry pending when no dead letter queue is configured', async () => {
    const uow = new InMemoryUnitOfWork();
    const outbox = new InMemoryOutbox(uow);
    const rejection = new MessageRejectedException('too large');
    const publisher = new StubPublisher(() => {
      throw rejection;
    });
    const relay = new OutboxRelay(outbox, publisher, deterministicRetryPolicy(3, async () => undefined));
    await appendEntries(1, outbox, uow);

    await expect(relay.relay()).rejects.toBe(rejection);

    expect(await outbox.readPending()).toHaveLength(1);
  });

  it('never publishes an entry whose unit of work was rolled back', async () => {
    const uow = new InMemoryUnitOfWork();
    const outbox = new InMemoryOutbox(uow);
    const publisher = new StubPublisher();
    const dlq = new InMemoryDeadLetterQueue();
    const relay = new OutboxRelay(outbox, publisher, deterministicRetryPolicy(3, async () => undefined), dlq);

    await uow
      .run(async () => {
        await outbox.append(integrationEvent('ORDER_PLACED'));
        throw new Error('work failed');
      })
      .catch(() => undefined);

    await relay.relay();

    expect(publisher.published).toEqual([]);
    expect(await dlq.readAll()).toEqual([]);
    expect(await outbox.readPending()).toEqual([]);
  });

  it('propagates the last error and leaves the entry pending when no dead letter queue is configured', async () => {
    const uow = new InMemoryUnitOfWork();
    const outbox = new InMemoryOutbox(uow);
    const failure = new Error('broker down');
    const publisher = new StubPublisher(() => {
      throw failure;
    });
    const relay = new OutboxRelay(outbox, publisher, deterministicRetryPolicy(2, async () => undefined));
    await appendEntries(1, outbox, uow);

    await expect(relay.relay()).rejects.toBe(failure);

    expect(publisher.published).toHaveLength(2);
    const pending = await outbox.readPending();
    expect(pending).toHaveLength(1);
    expect(pending.map((entry) => entry.event.name)).toEqual(['ORDER_PLACED_1']);
  });

  it('joins the running relay when called again before it finishes, then relays again once it is done', async () => {
    const uow = new InMemoryUnitOfWork();
    const outbox = new InMemoryOutbox(uow);
    const publisher = new StubPublisher();
    const relay = new OutboxRelay(outbox, publisher, deterministicRetryPolicy(3, async () => undefined));
    await appendEntries(2, outbox, uow);

    await Promise.all([relay.relay(), relay.relay()]);

    expect(publisher.published.map((event) => event.name)).toEqual(['ORDER_PLACED_1', 'ORDER_PLACED_2']);

    await appendEntries(1, outbox, uow);
    await relay.relay();

    expect(publisher.published).toHaveLength(3);
  });

  it('rejects every overlapping call with the same error, and the next relay starts over', async () => {
    const uow = new InMemoryUnitOfWork();
    const outbox = new InMemoryOutbox(uow);
    const failure = new Error('broker down');
    const publisher = new StubPublisher((attempt) => {
      if (attempt === 1) throw failure;
    });
    const relay = new OutboxRelay(outbox, publisher, deterministicRetryPolicy(1, async () => undefined));
    await appendEntries(1, outbox, uow);

    const results = await Promise.allSettled([relay.relay(), relay.relay()]);

    expect(results).toEqual([
      { status: 'rejected', reason: failure },
      { status: 'rejected', reason: failure },
    ]);

    await relay.relay();

    expect(await outbox.readPending()).toEqual([]);
  });
});