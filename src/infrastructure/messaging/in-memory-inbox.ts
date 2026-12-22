import type { IInbox, InboxClaim } from '../../application/messages/inbox.js';

/**
 * In-memory `IInbox` for tests and prototypes, in the same spirit as the other in-memory adapters:
 * one process, nothing survives a restart. That is also why its claims never expire: a crash takes
 * them with it.
 *
 * It keeps each value as it is, without serializing it, and never prunes: it grows with every distinct id it sees. That is fine for tests and prototypes;
 * a production adapter must persist the processed ids or bound their growth (for example with a
 * time-windowed or capped store), or memory grows without limit.
 */
export class InMemoryInbox implements IInbox {
  private readonly claimedIds = new Set<string>();
  private readonly processedValues = new Map<string, unknown>();

  /** Atomic because nothing awaits between the check and the claim. */
  async claim(id: string): Promise<InboxClaim> {
    if (this.processedValues.has(id)) return { status: 'processed', value: this.processedValues.get(id) };
    if (this.claimedIds.has(id)) return { status: 'in-progress' };
    this.claimedIds.add(id);
    return { status: 'claimed' };
  }

  async complete(id: string, value?: unknown): Promise<void> {
    this.claimedIds.delete(id);
    if (!this.processedValues.has(id)) this.processedValues.set(id, value);
  }

  async release(id: string): Promise<void> {
    this.claimedIds.delete(id);
  }
}
