import type { IInbox, InboxClaim } from '../../application/messages/inbox.js';

/**
 * In-memory `IInbox` for tests and prototypes, in the same spirit as the other in-memory adapters:
 * one process, nothing survives a restart. That is also why its claims never expire: a crash takes
 * them with it.
 *
 * It never prunes: it grows with every distinct id it sees. That is fine for tests and prototypes;
 * a production adapter must persist the processed ids or bound their growth (for example with a
 * time-windowed or capped store), or memory grows without limit.
 */
export class InMemoryInbox implements IInbox {
  private readonly claimedIds = new Set<string>();
  private readonly processedIds = new Set<string>();

  /** Atomic because nothing awaits between the check and the claim. */
  async claim(id: string): Promise<InboxClaim> {
    if (this.processedIds.has(id)) return { status: 'processed' };
    if (this.claimedIds.has(id)) return { status: 'in-progress' };
    this.claimedIds.add(id);
    return { status: 'claimed' };
  }

  async complete(id: string): Promise<void> {
    this.claimedIds.delete(id);
    this.processedIds.add(id);
  }

  async release(id: string): Promise<void> {
    this.claimedIds.delete(id);
  }
}
