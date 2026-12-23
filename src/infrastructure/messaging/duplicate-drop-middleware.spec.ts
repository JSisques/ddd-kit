import { describe, expect, it, vi } from 'vitest';

import { generateIntegrationEvent, type IntegrationEvent } from '../../application/events/integration-event.js';
import type { IInbox } from '../../application/messages/inbox.js';
import { MessageInProgressException } from '../../application/messages/message-in-progress.exception.js';
import type { IBusMiddleware } from '../../application/middleware/bus-middleware.js';
import { runWithMiddlewares } from '../buses/middleware-chain.js';
import { InMemoryInbox } from './in-memory-inbox.js';
import { InMemoryMessageConsumer } from './in-memory-message-consumer.js';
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
    await new DuplicateDropEventBusMiddleware(inbox).handle(event, async () => {});
    const log: string[] = [];

    const result = await runWithMiddlewares([new DuplicateDropEventBusMiddleware(inbox)], event, async () => {
      log.push('handler');
    });

    expect(result).toBeUndefined();
    expect(log).toEqual([]);
  });

  it('passes a fresh message through, propagates the handler result and completes the claim once it succeeds', async () => {
    const inbox = new InMemoryInbox();
    const event = integrationEvent('ORDER_PLACED');
    const log: string[] = [];

    const result = await runWithMiddlewares([new DuplicateDropEventBusMiddleware(inbox)], event, async () => {
      log.push('handler');
      return 'delivered';
    });

    expect(result).toBe('delivered');
    expect(log).toEqual(['handler']);
    await expect(inbox.claim(event.eventId)).resolves.toEqual({ status: 'processed' });
  });

  it('propagates a failing handler unchanged and releases the claim, so a redelivery retries it', async () => {
    const inbox = new InMemoryInbox();
    const event = integrationEvent('ORDER_PLACED');
    const failure = new Error('handler failed');

    await expect(
      runWithMiddlewares([new DuplicateDropEventBusMiddleware(inbox)], event, async () => {
        throw failure;
      }),
    ).rejects.toBe(failure);

    await expect(inbox.claim(event.eventId)).resolves.toEqual({ status: 'claimed', token: expect.any(String) });
  });

  it('runs the handler once for two concurrent deliveries and rejects the second, so it is redelivered', async () => {
    const middleware = new DuplicateDropEventBusMiddleware(new InMemoryInbox());
    const event = integrationEvent('ORDER_PLACED');
    const handler = vi.fn(async () => 'delivered');

    const [first, second] = await Promise.allSettled([
      middleware.handle(event, handler),
      middleware.handle(event, handler),
    ]);

    expect(first).toEqual({ status: 'fulfilled', value: 'delivered' });
    expect(second).toMatchObject({ status: 'rejected', reason: { code: MessageInProgressException.CODE } });
    expect(handler).toHaveBeenCalledTimes(1);
    await expect(middleware.handle(event, handler)).resolves.toBeUndefined();
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('lets a handler deliver another event through the same middleware, but not its own', async () => {
    const middleware = new DuplicateDropEventBusMiddleware(new InMemoryInbox());
    const outer = integrationEvent('ORDER_PLACED');
    const inner = integrationEvent('STOCK_RESERVED');

    const result = await middleware.handle(outer, async () => {
      await expect(middleware.handle(outer, async () => 'again')).rejects.toBeInstanceOf(MessageInProgressException);
      return middleware.handle(inner, async () => 'inner');
    });

    expect(result).toBe('inner');
  });

  it('completes and releases with the token of its own claim', async () => {
    const complete = vi.fn(async () => {});
    const release = vi.fn(async () => {});
    const inbox: IInbox = {
      claim: async () => ({ status: 'claimed', token: 'token-1' }),
      complete,
      release,
      prune: async () => 0,
    };
    const middleware = new DuplicateDropEventBusMiddleware(inbox);
    const event = integrationEvent('ORDER_PLACED');

    await middleware.handle(event, async () => 'delivered');
    await middleware.handle(event, async () => Promise.reject(new Error('handler failed'))).catch(() => undefined);

    expect(complete.mock.calls).toEqual([[event.eventId, 'token-1']]);
    expect(release.mock.calls).toEqual([[event.eventId, 'token-1']]);
  });

  it('propagates a rejecting claim unchanged and never invokes the handler', async () => {
    const failure = new Error('inbox read failed');
    const inbox: IInbox = {
      claim: async () => {
        throw failure;
      },
      complete: async () => {},
      release: async () => {},
      prune: async () => 0,
    };
    const handler = vi.fn(async () => {});

    await expect(
      new DuplicateDropEventBusMiddleware(inbox).handle(integrationEvent('ORDER_PLACED'), handler),
    ).rejects.toBe(failure);

    expect(handler).not.toHaveBeenCalled();
  });

  it('propagates a rejecting complete and keeps the claim, so a redelivery does not run the handler again', async () => {
    const failure = new Error('inbox write failed');
    const inner = new InMemoryInbox();
    const release = vi.fn((id: string, token: string) => inner.release(id, token));
    const inbox: IInbox = {
      claim: (id) => inner.claim(id),
      complete: async () => {
        throw failure;
      },
      release,
      prune: async () => 0,
    };
    const middleware = new DuplicateDropEventBusMiddleware(inbox);
    const event = integrationEvent('ORDER_PLACED');
    const handler = vi.fn(async () => {});

    await expect(middleware.handle(event, handler)).rejects.toBe(failure);
    await expect(middleware.handle(event, handler)).rejects.toBeInstanceOf(MessageInProgressException);

    expect(release).not.toHaveBeenCalled();
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('rejects with the handler error when releasing the claim also fails', async () => {
    const failure = new Error('handler failed');
    const inbox: IInbox = {
      claim: async () => ({ status: 'claimed', token: 'token-1' }),
      complete: async () => {},
      release: async () => {
        throw new Error('release failed');
      },
      prune: async () => 0,
    };

    await expect(
      new DuplicateDropEventBusMiddleware(inbox).handle(integrationEvent('ORDER_PLACED'), async () => {
        throw failure;
      }),
    ).rejects.toBe(failure);
  });

  describe('when the handler and the release both fail', () => {
    const failure = new Error('handler failed');
    const releaseFailure = new Error('release failed');
    const inbox: IInbox = {
      claim: async () => ({ status: 'claimed', token: 'token-1' }),
      complete: async () => {},
      release: async () => {
        throw releaseFailure;
      },
      prune: async () => 0,
    };
    const fail = async (): Promise<never> => {
      throw failure;
    };

    it('reports the error of the release and the id, and rejects with the one of the handler', async () => {
      const onReleaseError = vi.fn();
      const event = integrationEvent('ORDER_PLACED');

      await expect(new DuplicateDropEventBusMiddleware(inbox, { onReleaseError }).handle(event, fail)).rejects.toBe(
        failure,
      );

      expect(onReleaseError.mock.calls).toEqual([[releaseFailure, event.eventId]]);
    });

    it.each([
      [
        'throws',
        () => {
          throw new Error('hook failed');
        },
      ],
      ['rejects', async () => Promise.reject(new Error('hook failed'))],
      ['never settles', () => new Promise<void>(() => {})],
    ])('rejects with the handler error also when the hook %s', async (_name, onReleaseError) => {
      const middleware = new DuplicateDropEventBusMiddleware(inbox, { onReleaseError });

      await expect(middleware.handle(integrationEvent('ORDER_PLACED'), fail)).rejects.toBe(failure);
    });
  });

  it('does not report anything when the release works', async () => {
    const onReleaseError = vi.fn();
    const middleware = new DuplicateDropEventBusMiddleware(new InMemoryInbox(), { onReleaseError });

    await expect(
      middleware.handle(integrationEvent('ORDER_PLACED'), async () => Promise.reject(new Error('handler failed'))),
    ).rejects.toThrow('handler failed');

    expect(onReleaseError).not.toHaveBeenCalled();
  });

  it('drops the duplicate on a real consumer delivery path: the registered handler runs once across two deliveries', async () => {
    const inbox = new InMemoryInbox();
    const consumer = new InMemoryMessageConsumer();
    consumer.use(new DuplicateDropEventBusMiddleware(inbox));
    const event = integrationEvent('ORDER_PLACED');
    const log: string[] = [];
    consumer.register(event.name, async () => {
      log.push('handler');
    });

    await consumer.deliver(event);
    await consumer.deliver(event);

    expect(log).toEqual(['handler']);
    await expect(inbox.claim(event.eventId)).resolves.toEqual({ status: 'processed' });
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