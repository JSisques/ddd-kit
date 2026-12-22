import { describe, expect, it, vi } from 'vitest';

import { currentHandledMessage } from '../../application/execution-context/execution-context-store.js';
import { generateIntegrationEvent, type IntegrationEvent } from '../../application/events/integration-event.js';
import type { IMessageConsumer, MessageHandler } from '../../application/messages/message-consumer.js';
import type { IMessagePublisher } from '../../application/messages/message-publisher.js';
import { InMemoryMessageConsumer } from './in-memory-message-consumer.js';
import { InMemoryMessagePublisher } from './in-memory-message-publisher.js';

const OCCURRED_AT = new Date('2026-01-01T00:00:00Z');

function integrationEvent(name: string): IntegrationEvent {
  return generateIntegrationEvent({ name, occurredAt: OCCURRED_AT, payload: { sku: name } });
}

// Compile-time conformance: each in-memory adapter implements its port.
const publisher: IMessagePublisher = new InMemoryMessagePublisher();
const consumer: IMessageConsumer = new InMemoryMessageConsumer();

describe('InMemoryMessagePublisher', () => {
  it('resolves when it publishes an event', async () => {
    await expect(publisher.publish(integrationEvent('ORDER_PLACED'))).resolves.toBeUndefined();
  });

  it('records the published event so tests and relays can observe it', async () => {
    const inMemory = new InMemoryMessagePublisher();
    const event = integrationEvent('ORDER_PLACED');

    await inMemory.publish(event);

    expect(inMemory.published).toHaveLength(1);
    expect(inMemory.published[0]).toBe(event);
  });

  it('records events in publish order, each exactly once', async () => {
    const inMemory = new InMemoryMessagePublisher();
    const first = integrationEvent('ORDER_PLACED');
    const second = integrationEvent('ORDER_CANCELLED');

    await inMemory.publish(first);
    await inMemory.publish(second);

    expect(inMemory.published).toEqual([first, second]);
  });

  it('hands out a snapshot: later records do not change an earlier one', async () => {
    const inMemory = new InMemoryMessagePublisher();
    await inMemory.publish(integrationEvent('ORDER_PLACED'));
    const snapshot = inMemory.published;

    await inMemory.publish(integrationEvent('ORDER_CANCELLED'));

    expect(snapshot).toHaveLength(1);
    expect(inMemory.published).toHaveLength(2);
  });
});

describe('InMemoryMessageConsumer', () => {
  it('delivers the event to the handler registered for its name', async () => {
    const inMemory = new InMemoryMessageConsumer();
    const event = integrationEvent('ORDER_PLACED');
    const delivered: IntegrationEvent[] = [];
    inMemory.register('ORDER_PLACED', (received) => {
      delivered.push(received);
    });

    await expect(inMemory.deliver(event)).resolves.toBeUndefined();
    expect(delivered).toHaveLength(1);
    expect(delivered[0]).toBe(event);
  });

  it('restores the context of the event around its handler, without a user', async () => {
    const inMemory = new InMemoryMessageConsumer();
    const event = generateIntegrationEvent({
      name: 'ORDER_PLACED',
      occurredAt: OCCURRED_AT,
      payload: {},
      correlationId: 'corr-1',
      causationId: 'command-1',
      tenantId: 'tenant-1',
    });
    const seen: unknown[] = [];
    inMemory.register('ORDER_PLACED', async () => {
      await Promise.resolve();
      seen.push(currentHandledMessage());
    });

    await inMemory.deliver(event);

    expect(seen).toEqual([
      {
        context: { correlationId: 'corr-1', causationId: 'command-1', userId: null, tenantId: 'tenant-1' },
        messageId: event.eventId,
      },
    ]);
    expect(currentHandledMessage()).toBeUndefined();
  });

  it('delivers only to the handler of the event name, never to handlers of other names', async () => {
    const inMemory = new InMemoryMessageConsumer();
    const seen: string[] = [];
    inMemory.register('ORDER_PLACED', () => {
      seen.push('placed');
    });
    inMemory.register('ORDER_CANCELLED', () => {
      seen.push('cancelled');
    });

    await inMemory.deliver(integrationEvent('ORDER_PLACED'));

    expect(seen).toEqual(['placed']);
  });

  it('delivers nothing and resolves when no handler is registered for the event name', async () => {
    await expect(consumer.deliver(integrationEvent('ORDER_PLACED'))).resolves.toBeUndefined();
  });

  it('propagates the original error when a handler throws', async () => {
    const inMemory = new InMemoryMessageConsumer();
    const failure = new Error('mail server down');
    inMemory.register('ORDER_PLACED', () => {
      throw failure;
    });

    await expect(inMemory.deliver(integrationEvent('ORDER_PLACED'))).rejects.toBe(failure);
  });

  it('propagates the original error when an async handler rejects', async () => {
    const inMemory = new InMemoryMessageConsumer();
    const failure = new Error('mail server down');
    const handler: MessageHandler = async () => {
      throw failure;
    };
    inMemory.register('ORDER_PLACED', handler);

    await expect(inMemory.deliver(integrationEvent('ORDER_PLACED'))).rejects.toBe(failure);
  });

  it('keeps the registered handlers intact when a handler fails', async () => {
    const inMemory = new InMemoryMessageConsumer();
    const failure = new Error('mail server down');
    let deliveries = 0;
    inMemory.register('ORDER_PLACED', () => {
      deliveries += 1;
      throw failure;
    });
    let cancelledSeen = false;
    inMemory.register('ORDER_CANCELLED', () => {
      cancelledSeen = true;
    });

    await expect(inMemory.deliver(integrationEvent('ORDER_PLACED'))).rejects.toBe(failure);
    // The failing handler is still registered, and the failure left the other handlers usable.
    await expect(inMemory.deliver(integrationEvent('ORDER_PLACED'))).rejects.toBe(failure);
    expect(deliveries).toBe(2);
    await expect(inMemory.deliver(integrationEvent('ORDER_CANCELLED'))).resolves.toBeUndefined();
    expect(cancelledSeen).toBe(true);
  });

  it('refuses a second, different handler for the same event name', () => {
    const inMemory = new InMemoryMessageConsumer();
    inMemory.register('ORDER_PLACED', () => undefined);

    expect(() => inMemory.register('ORDER_PLACED', () => undefined)).toThrow(
      'a handler is already registered for event name "ORDER_PLACED"',
    );
  });

  it('lets the same handler be registered again under the same name as a no-op', async () => {
    const inMemory = new InMemoryMessageConsumer();
    const handler: MessageHandler = () => undefined;
    inMemory.register('ORDER_PLACED', handler);

    expect(() => inMemory.register('ORDER_PLACED', handler)).not.toThrow();
    await expect(inMemory.deliver(integrationEvent('ORDER_PLACED'))).resolves.toBeUndefined();
  });

  it('wraps the handler with its middlewares: the first added is the outermost, and errors pass unchanged', async () => {
    const inMemory = new InMemoryMessageConsumer();
    const event = generateIntegrationEvent({ name: 'ORDER_PLACED', occurredAt: OCCURRED_AT, payload: {} });
    const failure = new Error('handler failed');
    const log: string[] = [];
    for (const name of ['first', 'second']) {
      inMemory.use({
        handle: async (message, next) => {
          expect(message).toBe(event);
          log.push(`${name} in`);
          try {
            return await next();
          } finally {
            log.push(`${name} out`);
          }
        },
      });
    }
    inMemory.register(event.name, () => {
      log.push('handler');
      throw failure;
    });

    await expect(inMemory.deliver(event)).rejects.toBe(failure);

    expect(log).toEqual(['first in', 'second in', 'handler', 'second out', 'first out']);
  });

  it('does not run its middlewares for an event without a handler', async () => {
    const inMemory = new InMemoryMessageConsumer();
    const handle = vi.fn(async (_message: unknown, next: () => Promise<unknown>) => next());
    inMemory.use({ handle });

    await inMemory.deliver(generateIntegrationEvent({ name: 'UNKNOWN', occurredAt: OCCURRED_AT, payload: {} }));

    expect(handle).not.toHaveBeenCalled();
  });
});
