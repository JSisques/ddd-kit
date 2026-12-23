import type { IntegrationEvent } from '../../application/events/integration-event.js';
import type { IMessageConsumer, MessageHandler } from '../../application/messages/message-consumer.js';
import type { IBusMiddleware } from '../../application/middleware/bus-middleware.js';
import { runWithMiddlewares } from '../buses/middleware-chain.js';

/** In-memory `IMessageConsumer`: stores one handler per event name and delivers events to it. */
export class InMemoryMessageConsumer implements IMessageConsumer {
  private readonly handlers = new Map<string, MessageHandler>();
  private readonly middlewares: IBusMiddleware<IntegrationEvent, unknown>[] = [];

  /** Adds a middleware that wraps the handler of every delivered event. First added runs first. */
  use(middleware: IBusMiddleware<IntegrationEvent, unknown>): void {
    this.middlewares.push(middleware);
  }

  /** Throws when a different handler is already registered for `name`; the same handler again is a no-op. */
  register(name: string, handler: MessageHandler): void {
    const existing = this.handlers.get(name);
    if (existing !== undefined && existing !== handler) {
      throw new Error(`InMemoryMessageConsumer: a handler is already registered for event name "${name}"`);
    }
    this.handlers.set(name, handler);
  }

  /**
   * Delivers `event` through the middlewares to the handler registered for `event.name`. When there is
   * none it resolves with nothing and runs no middleware, so an inbox never marks an ignored event. A handler that throws or rejects propagates its original error object, unwrapped.
   */
  async deliver(event: IntegrationEvent): Promise<void> {
    const handler = this.handlers.get(event.name);
    if (handler === undefined) return;
    await runWithMiddlewares(this.middlewares, event, async () => handler(event));
  }
}