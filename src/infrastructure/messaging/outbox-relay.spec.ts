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
  it('requires a dead letter queue, so a rejected message never blocks the ones behind it', () => {
    const outbox = new InMemoryOutbox(new InMemoryUnitOfWork());
    // @ts-expect-error the dead letter queue is not optional
    const relay = new OutboxRelay(outbox, new StubPublisher());

    expect(relay).toBeInstanceOf(OutboxRelay);
  });

  it('publishes each pending entry and marks it sent on success', async () => {
    const uow = new InMemoryUnitOfWork();
    const outbox = new InMemoryOutbox(uow);
    const publisher = new StubPublisher();
    const dlq = new InMemoryDeadLetterQueue();
    const relay = new OutboxRelay(outbox, publisher, dlq, deterministicRetryPolicy(3, async () => undefined));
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
    const relay = new OutboxRelay(outbox, publisher, dlq, deterministicRetryPolicy(3, async () => undefined));
    await appendEntries(3, outbox, uow);

    await relay.relay();

    expect(publisher.published.map((event) => event.name)).toEqual([
      'ORDER_PLACED_1',
      'ORDER_PLACED_2',
      'ORDER_PLACED_3',
    ]);
    expect(await outbox.readPending()).toEqual([]);
  });

  it('publishes the whole backlog in append order, claiming at most batchSize entries at a time', async () => {
    const uow = new InMemoryUnitOfWork();
    const outbox = new InMemoryOutbox(uow);
    const claimed: number[] = [];
    const claimPending = outbox.claimPending.bind(outbox);
    outbox.claimPending = async (claim) => {
      const batch = await claimPending(claim);
      claimed.push(batch.length);
      return batch;
    };
    const publisher = new StubPublisher();
    const relay = new OutboxRelay(outbox, publisher, new InMemoryDeadLetterQueue(), undefined, { batchSize: 2 });
    await appendEntries(5, outbox, uow);

    await relay.relay();

    expect(publisher.published.map((event) => event.name)).toEqual([1, 2, 3, 4, 5].map((index) => `ORDER_PLACED_${index}`));
    expect(claimed).toEqual([2, 2, 1]);
    expect(await outbox.readPending()).toEqual([]);
  });

  it('shares the entries between two relays that run at once: each entry is published once', async () => {
    const uow = new InMemoryUnitOfWork();
    const outbox = new InMemoryOutbox(uow);
    const first = new StubPublisher();
    const second = new StubPublisher();
    await appendEntries(6, outbox, uow);

    await Promise.all([
      new OutboxRelay(outbox, first, new InMemoryDeadLetterQueue(), undefined, { batchSize: 2 }).relay(),
      new OutboxRelay(outbox, second, new InMemoryDeadLetterQueue(), undefined, { batchSize: 2 }).relay(),
    ]);

    const published = [...first.published, ...second.published].map((event) => event.name).sort();
    expect(published).toEqual([1, 2, 3, 4, 5, 6].map((index) => `ORDER_PLACED_${index}`));
    expect(first.published).not.toHaveLength(0);
    expect(second.published).not.toHaveLength(0);
    expect(await outbox.readPending()).toEqual([]);
  });

  it('stops publishing a batch when its lease ends, so it leaves alone what another relay took', async () => {
    let now = OCCURRED_AT.getTime();
    const clock = { now: () => new Date(now) };
    const uow = new InMemoryUnitOfWork();
    const outbox = new InMemoryOutbox(uow, clock);
    const published: string[] = [];
    const publisher: IMessagePublisher = {
      publish: async (event) => {
        published.push(event.name);
        if (published.length > 1) return;
        // The first publication outlives the lease; meanwhile another relay claims the second entry.
        now += 1_000;
        const [sent] = await outbox.readPending();
        await outbox.markSent(sent!.id);
        await outbox.claimPending({ claimant: 'other relay', limit: 1, leaseMs: 60_000 });
      },
    };
    const relay = new OutboxRelay(outbox, publisher, new InMemoryDeadLetterQueue(), undefined, { batchSize: 3, leaseMs: 1_000, clock });
    await appendEntries(3, outbox, uow);

    await relay.relay();

    expect(published).toEqual(['ORDER_PLACED_1', 'ORDER_PLACED_3']);
    expect((await outbox.readPending()).map((entry) => entry.event.name)).toEqual(['ORDER_PLACED_2']);
  });

  it('keeps an entry to itself while publishing it, even when it starts late in the lease', async () => {
    let now = OCCURRED_AT.getTime();
    const clock = { now: () => new Date(now) };
    const uow = new InMemoryUnitOfWork();
    const outbox = new InMemoryOutbox(uow, clock);
    const takenByOther: string[] = [];
    const publisher: IMessagePublisher = {
      publish: async () => {
        now += 400;
        const taken = await outbox.claimPending({ claimant: 'other relay', limit: 1, leaseMs: 1 });
        takenByOther.push(...taken.map((entry) => entry.event.name));
      },
    };
    const relay = new OutboxRelay(outbox, publisher, new InMemoryDeadLetterQueue(), undefined, { batchSize: 4, leaseMs: 1_000, clock });
    await appendEntries(4, outbox, uow);

    await relay.relay();

    expect(takenByOther).toEqual([]);
    expect(await outbox.readPending()).toEqual([]);
  });

  it('starts again from the oldest entry after an outage in which its claim could not be released', async () => {
    const uow = new InMemoryUnitOfWork();
    const outbox = new InMemoryOutbox(uow);
    const release = outbox.release.bind(outbox);
    let isDown = false;
    outbox.release = async (claimant) => {
      if (isDown) throw new Error('database down');
      await release(claimant);
    };
    const failure = new Error('broker down');
    const publisher = new StubPublisher((attempt) => {
      if (attempt > 1) return;
      isDown = true;
      throw failure;
    });
    const relay = new OutboxRelay(
      outbox,
      publisher,
      new InMemoryDeadLetterQueue(),
      deterministicRetryPolicy(1, async () => undefined),
      { batchSize: 2 },
    );
    await appendEntries(3, outbox, uow);

    await expect(relay.relay()).rejects.toBe(failure);
    await expect(relay.relay()).rejects.toThrow('database down');
    isDown = false;
    await relay.relay();

    expect(publisher.published.map((event) => event.name)).toEqual([
      'ORDER_PLACED_1',
      'ORDER_PLACED_1',
      'ORDER_PLACED_2',
      'ORDER_PLACED_3',
    ]);
    expect(await outbox.readPending()).toEqual([]);
  });

  it.each([
    [{ batchSize: 0 }, 'limit to be an integer >= 1'],
    [{ leaseMs: 0 }, 'leaseMs to be a finite number > 0'],
  ])('refuses the options %o', (options, message) => {
    const outbox = new InMemoryOutbox(new InMemoryUnitOfWork());

    expect(() => new OutboxRelay(outbox, new StubPublisher(), new InMemoryDeadLetterQueue(), undefined, options)).toThrow(message);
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
      dlq,
      deterministicRetryPolicy(3, async (delayMs) => {
        delays.push(delayMs);
      }),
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
    const relay = new OutboxRelay(outbox, publisher, dlq, deterministicRetryPolicy(3, async () => undefined));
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
    const relay = new OutboxRelay(outbox, publisher, dlq, deterministicRetryPolicy(3, async () => undefined));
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
    const relay = new OutboxRelay(outbox, publisher, dlq, deterministicRetryPolicy(3, async () => undefined));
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
      const relay = new OutboxRelay(outbox, publisher, dlq, deterministicRetryPolicy(3, async () => undefined));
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
    const relay = new OutboxRelay(outbox, publisher, dlq, deterministicRetryPolicy(2, async () => undefined));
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
    const relay = new OutboxRelay(outbox, publisher, dlq, deterministicRetryPolicy(3, async () => undefined));
    await appendEntries(10, outbox, uow);

    await expect(relay.relay()).rejects.toBeInstanceOf(CircuitOpenException);

    expect(broker.published).toHaveLength(2);
    expect(await dlq.readAll()).toEqual([]);
    expect(await outbox.readPending()).toHaveLength(10);
  });

  it('never publishes an entry whose unit of work was rolled back', async () => {
    const uow = new InMemoryUnitOfWork();
    const outbox = new InMemoryOutbox(uow);
    const publisher = new StubPublisher();
    const dlq = new InMemoryDeadLetterQueue();
    const relay = new OutboxRelay(outbox, publisher, dlq, deterministicRetryPolicy(3, async () => undefined));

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

  it('joins the running relay when called again before it finishes, then relays again once it is done', async () => {
    const uow = new InMemoryUnitOfWork();
    const outbox = new InMemoryOutbox(uow);
    const publisher = new StubPublisher();
    const relay = new OutboxRelay(outbox, publisher, new InMemoryDeadLetterQueue(), deterministicRetryPolicy(3, async () => undefined));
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
    const relay = new OutboxRelay(outbox, publisher, new InMemoryDeadLetterQueue(), deterministicRetryPolicy(1, async () => undefined));
    await appendEntries(1, outbox, uow);

    const results = await Promise.allSettled([relay.relay(), relay.relay()]);

    expect(results).toEqual([
      { status: 'rejected', reason: failure },
      { status: 'rejected', reason: failure },
    ]);

    await relay.relay();

    expect(await outbox.readPending()).toEqual([]);
  });

  it('rejects with the rejection and the queue error when the dead letter cannot be recorded, leaving the entry pending', async () => {
    const uow = new InMemoryUnitOfWork();
    const outbox = new InMemoryOutbox(uow);
    const rejection = new MessageRejectedException('too large');
    const queueError = new Error('queue down');
    const publisher = new StubPublisher(() => {
      throw rejection;
    });
    const dlq = new InMemoryDeadLetterQueue();
    dlq.record = async () => {
      throw queueError;
    };
    const relay = new OutboxRelay(outbox, publisher, dlq, deterministicRetryPolicy(3, async () => undefined));
    await appendEntries(1, outbox, uow);

    const failure = await relay.relay().catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(AggregateError);
    expect((failure as AggregateError).errors).toEqual([rejection, queueError]);
    expect(await outbox.readPending()).toHaveLength(1);
  });
});