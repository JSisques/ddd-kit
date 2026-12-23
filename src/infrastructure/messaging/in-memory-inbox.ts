import type { IClock } from '../../application/clock/clock.js';
import type { IInbox, IInboxPruner, InboxClaim } from '../../application/messages/inbox.js';
import { generateUuidV7 } from '../../domain/value-objects/uuid/generate-uuid-v7.js';
import { SystemClock } from '../clock/system-clock.js';

/** What the adapter stores for a processed id. */
interface IProcessedRecord {
  readonly value: unknown;
  readonly processedAt: number;
}

/**
 * In-memory `IInbox` and `IInboxPruner` for tests and prototypes, in the same spirit as the other in-memory adapters:
 * one process, nothing survives a restart. That is also why its claims never expire: a crash takes
 * them with it.
 *
 * It copies each value with `structuredClone` on `complete` and on `claim`, so changing the value on
 * either side never reaches the stored one. The value must therefore be plain data: a function in it makes
 * `complete` reject and keeps the claim, and an instance of a class comes back as a plain object.
 *
 * It grows with every distinct id it sees until someone calls {@link prune}. The time each id was
 * processed comes from the clock, the system one by default.
 */
export class InMemoryInbox implements IInbox, IInboxPruner {
  /** The token of the current claim of each id. */
  private readonly claimTokens = new Map<string, string>();
  private readonly processed = new Map<string, IProcessedRecord>();

  constructor(private readonly clock: IClock = new SystemClock()) {}

  /** Atomic because nothing awaits between the check and the claim. */
  async claim(id: string): Promise<InboxClaim> {
    const processed = this.processed.get(id);
    if (processed) return { status: 'processed', value: structuredClone(processed.value) };
    if (this.claimTokens.has(id)) return { status: 'in-progress' };
    const token = generateUuidV7();
    this.claimTokens.set(id, token);
    return { status: 'claimed', token };
  }

  async complete(id: string, token: string, value?: unknown): Promise<void> {
    if (this.claimTokens.get(id) !== token) return;
    // Copied first, so a value that cannot be copied leaves the claim as it was.
    const record = { value: structuredClone(value), processedAt: this.clock.now().getTime() };
    this.claimTokens.delete(id);
    this.processed.set(id, record);
  }

  async release(id: string, token: string): Promise<void> {
    if (this.claimTokens.get(id) === token) this.claimTokens.delete(id);
  }

  async prune(processedBefore: Date): Promise<number> {
    let deleted = 0;
    for (const [id, { processedAt }] of this.processed) {
      if (processedAt < processedBefore.getTime()) {
        this.processed.delete(id);
        deleted += 1;
      }
    }
    return deleted;
  }
}
