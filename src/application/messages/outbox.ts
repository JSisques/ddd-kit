import type { IntegrationEvent } from '../events/integration-event.js';

/**
 * An integration event waiting to leave, as stored in an {@link IOutbox}
 * ([ADR-0016](../../../docs/decisions/0016-integration-events-travel-through-an-outbox-and-an-inbox.md)).
 * Pending/sent state lives in the adapter, not here: the entry is the minimal public shape.
 */
// The entry is the public shape the issue and the design name `OutboxEntry`; renaming it to the
// interface-prefix convention would diverge the public API, waived here as for `IntegrationEvent`.
// eslint-disable-next-line @typescript-eslint/naming-convention
export interface OutboxEntry {
  /** Identifier the outbox gave the entry; the relay marks and discards by it. */
  readonly id: string;
  /** The integration event waiting to be published. */
  readonly event: IntegrationEvent;
  /** When the entry was appended inside its unit of work. */
  readonly appendedAt: Date;
}

/** What a relay asks for when it claims pending entries with {@link IOutbox.claimPending}. */
export interface IOutboxClaim {
  /** Identifies who claims, so {@link IOutbox.release} frees only its entries. Unique per claimant. */
  readonly claimant: string;
  /** Most entries to claim. Must be an integer >= 1. */
  readonly limit: number;
  /** Milliseconds the entries belong to the claimant. Must be a finite number > 0. */
  readonly leaseMs: number;
}

/**
 * Port that stores integration events inside the unit of work and lets the relay publish them
 * ([ADR-0016](../../../docs/decisions/0016-integration-events-travel-through-an-outbox-and-an-inbox.md),
 * issue #35): the append commits atomically with the unit of work, so an entry never exists for a
 * work that throws, and delivery is at least once — the relay publishes pending entries until they
 * are marked sent or end in the dead letter queue. Several relays share the entries by claiming them:
 * a claimed entry belongs to one relay until its lease ends, so a relay that dies blocks nothing.
 */
export interface IOutbox {
  /**
   * Appends `event` as pending inside the unit of work being run: the entry becomes visible to
   * {@link readPending} only when the work commits, and is discarded when the work throws.
   * Throws `UnitOfWorkNotActiveException` when called outside an active unit of work.
   */
  append(event: IntegrationEvent): Promise<void>;

  /**
   * Pending entries — appended, not yet marked sent nor discarded, claimed or not — in append order:
   * all of them, or the oldest `limit`, an integer >= 1. It claims nothing. Later appends, marks and
   * discards do not change a snapshot already returned.
   */
  readPending(limit?: number): Promise<readonly OutboxEntry[]>;

  /**
   * Claims the oldest pending entries that nobody holds, up to `claim.limit`, and resolves with them
   * in append order. For `claim.leaseMs` no other claim returns them; after that they can be claimed
   * again. Selecting and claiming must be one atomic step, so two claims at once never share an entry.
   */
  claimPending(claim: IOutboxClaim): Promise<readonly OutboxEntry[]>;

  /**
   * Frees the entries `claimant` still holds, so the next claim can take them without waiting for the
   * lease. It must not free an entry that another claimant took since. No-op when it holds none.
   */
  release(claimant: string): Promise<void>;

  /**
   * Marks the entry `id` sent, so {@link readPending} no longer returns it. No-op for an unknown id.
   */
  markSent(id: string): Promise<void>;

  /**
   * Removes the entry `id` entirely — an entry that ended in the dead letter queue, so the relay
   * does not reprocess it forever. No-op for an unknown id.
   */
  discard(id: string): Promise<void>;
}

/** Throws a `TypeError` when `limit` breaks the port contract: it must be an integer >= 1. */
export function assertValidOutboxLimit(limit: number): void {
  if (!Number.isInteger(limit) || limit < 1) {
    throw new TypeError('assertValidOutboxLimit: requires limit to be an integer >= 1');
  }
}

/** Throws a `TypeError` when `leaseMs` breaks the port contract: it must be a finite number > 0. */
export function assertValidOutboxLease(leaseMs: number): void {
  if (!Number.isFinite(leaseMs) || leaseMs <= 0) {
    throw new TypeError('assertValidOutboxLease: requires leaseMs to be a finite number > 0');
  }
}
