import type { IntegrationEvent } from '../../application/events/integration-event.js';
import type { IDeadLetterQueue } from '../../application/messages/dead-letter-queue.js';
import type { IInbox } from '../../application/messages/inbox.js';
import type { IMessageConsumer, MessageHandler } from '../../application/messages/message-consumer.js';
import { DuplicateDropEventBusMiddleware, type IDuplicateDropOptions } from './duplicate-drop-middleware.js';
import type { RetryPolicy } from './retry-policy.js';

/**
 * Consumer that adds the inbox, the retry policy and the dead letter queue, in that order, to another
 * one ([ADR-0016](../../../docs/decisions/0016-integration-events-travel-through-an-outbox-and-an-inbox.md)):
 *
 * 1. Inbox: an event already processed is dropped. The claim covers every attempt.
 * 2. Retry: `consumer.deliver` runs again while the policy allows it.
 * 3. Dead letter queue: an event the policy gives up on is recorded, and `deliver` resolves, so the
 *    broker can acknowledge it. Its claim is released and not completed: a replay carries the same
 *    `eventId`, and a processed one would be dropped.
 *
 * `deliver` rejects when the broker has to deliver the event again: the inbox fails, the event is still
 * being processed (`MessageInProgressException`), or the dead letter cannot be recorded. None of those
 * failures is retried here or sent to the dead letter queue.
 *
 * Do not add `DuplicateDropEventBusMiddleware` with the same inbox to the wrapped consumer: it would
 * find every event already claimed by this pipeline.
 */
export class MessageConsumerPipeline implements IMessageConsumer {
  private readonly duplicates: DuplicateDropEventBusMiddleware;

  constructor(
    private readonly consumer: IMessageConsumer,
    inbox: IInbox,
    private readonly retryPolicy: RetryPolicy,
    private readonly deadLetterQueue: IDeadLetterQueue,
    options: IDuplicateDropOptions = {},
  ) {
    this.duplicates = new DuplicateDropEventBusMiddleware(inbox, options);
  }

  /** Registers `handler` in the wrapped consumer. */
  register(name: string, handler: MessageHandler): void {
    this.consumer.register(name, handler);
  }

  /**
   * Resolves once `event` is processed, dropped as a duplicate or dead lettered. Rejects when it must be
   * delivered again, with an `AggregateError` of the handler's and the queue's errors when the dead
   * letter cannot be recorded.
   */
  async deliver(event: IntegrationEvent): Promise<void> {
    const outcome = { isDeadLettered: false };
    try {
      await this.duplicates.handle(event, async () => {
        let attempts = 0;
        try {
          await this.retryPolicy.execute(async () => {
            attempts += 1;
            await this.consumer.deliver(event);
          });
        } catch (error) {
          await this.recordDeadLetter(event, error, attempts);
          outcome.isDeadLettered = true;
          // Rethrown so the middleware releases the claim instead of completing it.
          throw error;
        }
      });
    } catch (error) {
      if (!outcome.isDeadLettered) throw error;
    }
  }

  private async recordDeadLetter(event: IntegrationEvent, lastError: unknown, attempts: number): Promise<void> {
    try {
      await this.deadLetterQueue.record({ event, lastError, attempts });
    } catch (error) {
      throw new AggregateError(
        [lastError, error],
        'MessageConsumerPipeline: a failed event could not be recorded in the dead letter queue',
      );
    }
  }
}
