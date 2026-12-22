import type { IClock } from '../../application/clock/clock.js';
import type { IDeadLetterQueue } from '../../application/messages/dead-letter-queue.js';
import type { IMessagePublisher } from '../../application/messages/message-publisher.js';
import { MessageRejectedException } from '../../application/messages/message-rejected.exception.js';
import {
  assertValidOutboxLease,
  assertValidOutboxLimit,
  type IOutbox,
  type OutboxEntry,
} from '../../application/messages/outbox.js';
import { generateUuidV7 } from '../../domain/value-objects/uuid/generate-uuid-v7.js';
import { SystemClock } from '../clock/system-clock.js';
import { RetryPolicy } from './retry-policy.js';

/** Retry policy used when the relay is built without one: three attempts, exponential backoff from 100ms. */
const DEFAULT_RETRY_POLICY = (): RetryPolicy =>
  new RetryPolicy({ maxAttempts: 3, baseDelayMs: 100, maxDelayMs: 10_000 });

const DEFAULT_BATCH_SIZE = 100;
const DEFAULT_LEASE_MS = 60_000;

/** Options that say how an {@link OutboxRelay} claims entries. */
export interface IOutboxRelayOptions {
  /** Most entries claimed at a time. Must be an integer >= 1. Defaults to 100. */
  readonly batchSize?: number;
  /**
   * Milliseconds a claimed batch belongs to this relay. Must be a finite number > 0. The relay starts
   * entries only in the first half, so an entry is published once if that takes less than the other
   * half, retries included; past it another relay may publish it too. Defaults to 60000.
   */
  readonly leaseMs?: number;
  /** Clock that tells when the lease ends. Defaults to `SystemClock`. */
  readonly clock?: IClock;
}

/**
 * Claims the outbox's pending entries in batches, publishes each one across the boundary and marks it
 * sent — delivery at least once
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
 * is still pending, as long as no other instance holds entries of the same outbox. A dead-lettered
 * message is the only gap; replaying it later publishes it out of order. A `relay()` called while another
 * runs on the same instance joins it.
 *
 * Several instances, such as one per process, share the work: each claims different entries. There is no
 * order between them, and the entries of one that dies wait until its lease ends, while later ones may
 * be published first. When the order matters, run one instance and, after a crash, wait for `leaseMs`
 * before the new process relays.
 */
export class OutboxRelay {
  /** The same for every relay of this instance, so each one can free what an earlier one left claimed. */
  private readonly claimant: string = generateUuidV7();
  private readonly batchSize: number;
  private readonly leaseMs: number;
  private readonly clock: IClock;
  private running: Promise<void> | undefined;

  constructor(
    private readonly outbox: IOutbox,
    private readonly publisher: IMessagePublisher,
    private readonly deadLetterQueue: IDeadLetterQueue,
    private readonly retryPolicy: RetryPolicy = DEFAULT_RETRY_POLICY(),
    options: IOutboxRelayOptions = {},
  ) {
    const { batchSize = DEFAULT_BATCH_SIZE, leaseMs = DEFAULT_LEASE_MS, clock = new SystemClock() } = options;
    assertValidOutboxLimit(batchSize);
    assertValidOutboxLease(leaseMs);
    this.batchSize = batchSize;
    this.leaseMs = leaseMs;
    this.clock = clock;
  }

  /**
   * Publishes every pending entry that no other instance holds, in append order: success marks the
   * entry sent; a rejected message is recorded in the dead letter queue and discarded. Rejects with
   * the last error, leaving the remaining entries pending, when a publication fails for any other
   * reason, and with an `AggregateError` of the rejection and the queue's error when the dead letter
   * cannot be recorded. It keeps claiming while the batches come back full. A call made while another one runs
   * settles with it, and an entry appended meanwhile may have to wait for the next relay.
   */
  relay(): Promise<void> {
    this.running ??= this.relayPending().finally(() => {
      this.running = undefined;
    });
    return this.running;
  }

  private async relayPending(): Promise<void> {
    // An earlier relay may have failed to release its entries; still claimed, they would be overtaken.
    await this.outbox.release(this.claimant);
    try {
      while (await this.relayBatch());
    } catch (error) {
      try {
        await this.outbox.release(this.claimant);
      } catch {
        // The first error says what went wrong; the next relay releases the entries before it claims.
      }
      throw error;
    }
  }

  /** Claims and publishes one batch; resolves with whether there may be more entries to claim. */
  private async relayBatch(): Promise<boolean> {
    // Read before claiming, so this relay takes the lease for ended no later than the outbox does.
    const claimedAt = this.clock.now().getTime();
    const batch = await this.outbox.claimPending({
      claimant: this.claimant,
      limit: this.batchSize,
      leaseMs: this.leaseMs,
    });
    for (const [index, entry] of batch.entries()) {
      // An entry started late could outlive the lease, so entries start only in its first half. The
      // first one is always published, so a lease that is too short cannot stall the relay.
      if (index > 0 && this.clock.now().getTime() - claimedAt >= this.leaseMs / 2) {
        // Freed so that the next claim starts again from the oldest entry.
        await this.outbox.release(this.claimant);
        return true;
      }
      await this.publishEntry(entry);
    }
    return batch.length === this.batchSize;
  }

  private async publishEntry(entry: OutboxEntry): Promise<void> {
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
      return;
    }
    await this.outbox.markSent(entry.id);
  }
}
