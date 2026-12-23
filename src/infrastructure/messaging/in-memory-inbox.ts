import type { IInbox, InboxClaim } from '../../application/messages/inbox.js';
import { generateUuidV7 } from '../../domain/value-objects/uuid/generate-uuid-v7.js';

/**
 * In-memory `IInbox` for tests and prototypes, in the same spirit as the other in-memory adapters:
 * one process, nothing survives a restart. That is also why its claims never expire: a crash takes
 * them with it.
 *
 * It copies each value with `structuredClone` on `complete` and on `claim`, so changing the value on
 * either side never reaches the stored one. The value must therefore be plain data: a function in it makes
 * `complete` reject and keeps the claim, and an instance of a class comes back as a plain object.
 *
 * It never prunes: it grows with every distinct id it sees. That is fine for tests and prototypes;
 * a production adapter must persist the processed ids or bound their growth (for example with a
 * time-windowed or capped store), or memory grows without limit.
 */
export class InMemoryInbox implements IInbox {
  /** The token of the current claim of each id. */
  private readonly claimTokens = new Map<string, string>();
  private readonly processedValues = new Map<string, unknown>();

  /** Atomic because nothing awaits between the check and the claim. */
  async claim(id: string): Promise<InboxClaim> {
    if (this.processedValues.has(id)) {
      return { status: 'processed', value: structuredClone(this.processedValues.get(id)) };
    }
    if (this.claimTokens.has(id)) return { status: 'in-progress' };
    const token = generateUuidV7();
    this.claimTokens.set(id, token);
    return { status: 'claimed', token };
  }

  async complete(id: string, token: string, value?: unknown): Promise<void> {
    if (this.claimTokens.get(id) !== token) return;
    // Copied first, so a value that cannot be copied leaves the claim as it was.
    const stored = structuredClone(value);
    this.claimTokens.delete(id);
    this.processedValues.set(id, stored);
  }

  async release(id: string, token: string): Promise<void> {
    if (this.claimTokens.get(id) === token) this.claimTokens.delete(id);
  }
}
