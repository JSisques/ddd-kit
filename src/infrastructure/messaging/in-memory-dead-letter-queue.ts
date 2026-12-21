import type { IDeadLetterMessage, IDeadLetterQueue } from '../../application/messages/dead-letter-queue.js';

/**
 * In-memory `IDeadLetterQueue`: stores the messages that ran out of attempts instead of dropping
 * them, so tests and later the inbox can inspect what never got through (no failure is swallowed).
 */
export class InMemoryDeadLetterQueue implements IDeadLetterQueue {
  private readonly entries: IDeadLetterMessage[] = [];

  /** Records the message, rejecting without storing anything when it carries no event or bad attempts. */
  async record(message: IDeadLetterMessage): Promise<void> {
    validateRecord(message);
    this.entries.push(message);
  }

  /** Snapshot of the recorded messages, in record order; later records do not change earlier snapshots. */
  readAll(): readonly IDeadLetterMessage[] {
    return [...this.entries];
  }
}

function validateRecord(message: IDeadLetterMessage): void {
  if (message === null || typeof message !== 'object' || message.event === undefined || typeof message.event !== 'object') {
    throw new TypeError('InMemoryDeadLetterQueue: record requires a message with an integration event');
  }
  if (!Number.isInteger(message.attempts) || message.attempts < 1) {
    throw new TypeError('InMemoryDeadLetterQueue: record requires attempts to be an integer >= 1');
  }
}