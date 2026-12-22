import type { IClock } from '../../application/clock/clock.js';
import {
  assertValidDeadLetterMessage,
  type IDeadLetterEntry,
  type IDeadLetterMessage,
  type IDeadLetterQueue,
} from '../../application/messages/dead-letter-queue.js';
import { generateUuidV7 } from '../../domain/value-objects/uuid/generate-uuid-v7.js';
import { SystemClock } from '../clock/system-clock.js';

/**
 * In-memory `IDeadLetterQueue`: stores the messages that ran out of attempts instead of dropping
 * them, so tests and later the inbox can inspect what never got through (no failure is swallowed).
 */
export class InMemoryDeadLetterQueue implements IDeadLetterQueue {
  private readonly entries: IDeadLetterEntry[] = [];

  constructor(private readonly clock: IClock = new SystemClock()) {}

  /** Records the message, rejecting without storing anything when it carries no event or bad attempts. */
  async record(message: IDeadLetterMessage): Promise<void> {
    assertValidDeadLetterMessage(message);
    this.entries.push({ ...message, id: generateUuidV7(), recordedAt: this.clock.now() });
  }

  /** Snapshot of the entries, in record order; later records and removals do not change earlier snapshots. */
  async readAll(): Promise<readonly IDeadLetterEntry[]> {
    return [...this.entries];
  }

  /** Removes the entry `id`. No-op for an unknown id. */
  async remove(id: string): Promise<void> {
    const index = this.entries.findIndex((entry) => entry.id === id);
    if (index !== -1) this.entries.splice(index, 1);
  }
}