import type { IDeadLetterQueue } from '../../application/messages/dead-letter-queue.js';
import type { IMessagePublisher } from '../../application/messages/message-publisher.js';
import { MessageRejectedException } from '../../application/messages/message-rejected.exception.js';
import type { IOutbox } from '../../application/messages/outbox.js';
import { RetryPolicy } from './retry-policy.js';

/** Retry policy used when the relay is built without one: three attempts, exponential backoff from 100ms. */
const DEFAULT_RETRY_POLICY = (): RetryPolicy =>
  new RetryPolicy({ maxAttempts: 3, baseDelayMs: 100, maxDelayMs: 10_000 });

/**
 * Reads the outbox's pending entries, publishes each one across the boundary and marks it sent —
 * delivery at least once
 * ([ADR-0016](../../../docs/decisions/0016-integration-events-travel-through-an-outbox-and-an-inbox.md),
 * issue #35). A failed publication is retried with the injected `RetryPolicy`, and what happens next
 * depends on the failure:
 *
 * - `MessageRejectedException`: the message itself cannot be published. It is not retried; it goes to
 *   the dead letter queue, the entry is discarded and the relay goes on with the next one. That is why
 *   the queue is required: without one the message would block every entry behind it, or be swallowed.
 * - Any other failure, once the attempts run out, is taken for an outage: `relay()` stops and rejects
 *   with the last error, and that entry and the ones behind it stay pending for the next relay.
 *
 * Ordering: one `relay()` publishes in append order and never publishes an entry while an earlier one
 * is still pending. A dead-lettered message is the only gap; replaying it later publishes it out of
 * order. A `relay()` called while another runs on the same instance joins it. Two instances over the same
 * outbox are not coordinated: they can publish an entry twice and out of order.
 */
export class OutboxRelay {
  private running: Promise<void> | undefined;

  constructor(
    private readonly outbox: IOutbox,
    private readonly publisher: IMessagePublisher,
    private readonly deadLetterQueue: IDeadLetterQueue,
    private readonly retryPolicy: RetryPolicy = DEFAULT_RETRY_POLICY(),
  ) {}

  /**
   * Publishes every pending entry in append order: success marks the entry sent; a rejected message
   * is recorded in the dead letter queue and discarded. Rejects with the last error, leaving the
   * remaining entries pending, when a publication fails for any other reason, and with an
   * `AggregateError` of the rejection and the queue's error when the dead letter cannot be
   * recorded. A call made while another one runs settles with it, and an entry appended meanwhile may
   * have to wait for the next relay.
   */
  relay(): Promise<void> {
    this.running ??= this.relayPending().finally(() => {
      this.running = undefined;
    });
    return this.running;
  }

  private async relayPending(): Promise<void> {
    const pending = await this.outbox.readPending();
    for (const entry of pending) {
      let attempts = 0;
      const rejection = await this.retryPolicy.execute(async () => {
        attempts += 1;
        try {
          await this.publisher.publish(entry.event);
          return undefined;
        } catch (error) {
          // Returned, not thrown, so the policy does not retry a message that can never be published.
          if (error instanceof MessageRejectedException) return error;
          throw error;
        }
      });
      if (rejection !== undefined) {
        try {
          await this.deadLetterQueue.record({ event: entry.event, lastError: rejection, attempts });
        } catch (error) {
          throw new AggregateError(
            [rejection, error],
            'OutboxRelay: a rejected message could not be recorded in the dead letter queue',
          );
        }
        await this.outbox.discard(entry.id);
        continue;
      }
      await this.outbox.markSent(entry.id);
    }
  }
}