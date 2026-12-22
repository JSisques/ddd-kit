import type { IntegrationEvent } from '../events/integration-event.js';

/**
 * A message that was given up, as recorded in the dead letter queue
 * ([ADR-0016](../../../docs/decisions/0016-integration-events-travel-through-an-outbox-and-an-inbox.md)).
 */
export interface IDeadLetterMessage {
  /** The integration event that was given up. */
  readonly event: IntegrationEvent;
  /**
   * The error of the last failed attempt, propagated unwrapped: typed as `unknown`, as `catch` sees
   * it, so a failure that is not an `Error` is preserved too and no failure is swallowed.
   */
  readonly lastError: unknown;
  /**
   * Attempts made before giving up, counted the way `RetryPolicy` counts them: 1-based, the first
   * attempt included. Must be an integer >= 1.
   */
  readonly attempts: number;
}

/** A dead letter message as the queue stores it: what was recorded, plus its identity and its time. */
export interface IDeadLetterEntry extends IDeadLetterMessage {
  /** Identifier the queue gave the entry; {@link IDeadLetterQueue.remove} removes by it. */
  readonly id: string;
  /** When the queue recorded the message. */
  readonly recordedAt: Date;
}

/**
 * Port that receives the integration events that are given up
 * ([ADR-0016](../../../docs/decisions/0016-integration-events-travel-through-an-outbox-and-an-inbox.md)):
 * a message is published, kept pending, or dead lettered, so no failure is swallowed. The relay (#35)
 * records through this port the messages rejected with `MessageRejectedException`; tests and later
 * inbox work read the recorded entries to inspect what never got through.
 *
 * To replay an entry, publish its `event` again and then `remove` it. In that order a failure between
 * the two steps publishes the event twice instead of losing it; delivery is at least once.
 */
export interface IDeadLetterQueue {
  /**
   * Records `message` — the event, its last error and the attempts made — as an entry with its own
   * id and time, so it can be inspected and replayed later. Resolves with nothing once the message has been recorded. Implementations
   * throw when `message` carries no integration event or `attempts` is not an integer >= 1, and a
   * rejected record leaves the queue unchanged: losing the message would swallow the failure.
   */
  record(message: IDeadLetterMessage): Promise<void>;

  /**
   * Resolves with a snapshot of the recorded entries, in record order; later records and removals
   * do not change earlier snapshots.
   */
  readAll(): Promise<readonly IDeadLetterEntry[]>;

  /** Removes the entry `id`, once it has been replayed or is not needed. No-op for an unknown id. */
  remove(id: string): Promise<void>;
}

/**
 * Validates a message against the port contract: it must carry an integration event and `attempts`
 * must be an integer >= 1. Implementations may use it in `record` to reject invalid input with a
 * `TypeError` before storing anything, leaving the queue unchanged: losing the message would swallow
 * the failure.
 */
export function assertValidDeadLetterMessage(message: IDeadLetterMessage): void {
  if (message === null || typeof message !== 'object' || message.event === undefined || typeof message.event !== 'object') {
    throw new TypeError('assertValidDeadLetterMessage: requires a message with an integration event');
  }
  if (!Number.isInteger(message.attempts) || message.attempts < 1) {
    throw new TypeError('assertValidDeadLetterMessage: requires attempts to be an integer >= 1');
  }
}