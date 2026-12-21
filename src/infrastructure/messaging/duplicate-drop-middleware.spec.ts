import { describe, expect, it } from 'vitest';

import { generateIntegrationEvent, type IntegrationEvent } from '../../application/events/integration-event.js';
import type { IBusMiddleware } from '../../application/middleware/bus-middleware.js';
import { runWithMiddlewares } from '../buses/middleware-chain.js';
import { InMemoryInbox } from './in-memory-inbox.js';
import { DuplicateDropEventBusMiddleware } from './duplicate-drop-middleware.js';

const OCCURRED_AT = new Date('2026-01-01T00:00:00Z');

function integrationEvent(name: string): IntegrationEvent {
  return generateIntegrationEvent({ name, occurredAt: OCCURRED_AT, payload: { sku: name } });
}

// Compile-time conformance: the middleware implements the bus middleware contract.
const conformanceInbox = new InMemoryInbox();
const conformanceMiddleware: IBusMiddleware<IntegrationEvent, unknown> =
  new DuplicateDropEventBusMiddleware(conformanceInbox);

describe('DuplicateDropEventBusMiddleware', () => {
  it('implements the IBusMiddleware contract', () => {
    expect(conformanceMiddleware).toBeDefined();
  });

  it('drops a message whose eventId was already processed and never invokes the handler', async () => {
    const inbox = new InMemoryInbox();
    const event = integrationEvent('ORDER_PLACED');
    await inbox.markProcessed(event.eventId);
    const log: string[] = [];

    const result = await runWithMiddlewares([new DuplicateDropEventBusMiddleware(inbox)], event, async () => {
      log.push('handler');
    });

    expect(result).toBeUndefined();
    expect(log).toEqual([]);
  });

  it('passes a fresh message through, propagates the handler result and marks the eventId once it succeeds', async () => {
    const inbox = new InMemoryInbox();
    const event = integrationEvent('ORDER_PLACED');
    const log: string[] = [];

    const result = await runWithMiddlewares([new DuplicateDropEventBusMiddleware(inbox)], event, async () => {
      log.push('handler');
      return 'delivered';
    });

    expect(result).toBe('delivered');
    expect(log).toEqual(['handler']);
    await expect(inbox.isProcessed(event.eventId)).resolves.toBe(true);
  });

  it('propagates a failing handler unchanged and leaves the eventId unmarked, so a redelivery retries it', async () => {
    const inbox = new InMemoryInbox();
    const event = integrationEvent('ORDER_PLACED');
    const failure = new Error('handler failed');

    await expect(
      runWithMiddlewares([new DuplicateDropEventBusMiddleware(inbox)], event, async () => {
        throw failure;
      }),
    ).rejects.toBe(failure);

    await expect(inbox.isProcessed(event.eventId)).resolves.toBe(false);
  });

  it('drops the second delivery of the same event: at-least-once redelivery runs the handler once', async () => {
    const inbox = new InMemoryInbox();
    const middleware = new DuplicateDropEventBusMiddleware(inbox);
    const event = integrationEvent('ORDER_PLACED');
    const log: string[] = [];
    const handler = async (): Promise<void> => {
      log.push('handler');
    };

    await runWithMiddlewares([middleware], event, handler);
    await runWithMiddlewares([middleware], event, handler);

    expect(log).toEqual(['handler']);
  });
});