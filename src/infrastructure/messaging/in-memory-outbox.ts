import type { IClock } from '../../application/clock/clock.js';
import type { IntegrationEvent } from '../../application/events/integration-event.js';
import {
  assertValidOutboxLease,
  assertValidOutboxLimit,
  type IOutbox,
  type IOutboxClaim,
  type OutboxEntry,
} from '../../application/messages/outbox.js';
import { generateUuidV7 } from '../../domain/value-objects/uuid/generate-uuid-v7.js';
import { SystemClock } from '../clock/system-clock.js';
import type { InMemoryUnitOfWork } from '../persistence/in-memory-unit-of-work.js';

/** An entry as the adapter stores it: the public entry plus the pending/sent state and its lease. */
interface IOutboxRecord {
  readonly entry: OutboxEntry;
  sent: boolean;
  lease?: { readonly claimant: string; readonly endsAt: number } | undefined;
}

/**
 * In-memory `IOutbox` for tests and prototypes, in the same spirit as the other in-memory adapters:
 * one process, nothing survives a restart. Each append registers its change with
 * {@link InMemoryUnitOfWork.registerChange}, so the entry commits atomically with the unit of work
 * and is discarded when the work throws — an entry from a rolled-back unit is never published.
 * Appending outside an active unit of work throws `UnitOfWorkNotActiveException`, exactly like the
 * unit of work's own change registration. `appendedAt` comes from the clock, the system one by default.
 * The real outbox adapter ships with the event store.
 */
export class InMemoryOutbox implements IOutbox {
  private readonly records: IOutboxRecord[] = [];

  constructor(
    private readonly unitOfWork: InMemoryUnitOfWork,
    private readonly clock: IClock = new SystemClock(),
  ) {}

  /**
   * Appends `event` as pending inside the running unit of work: the entry becomes visible only when
   * the work commits. Throws `UnitOfWorkNotActiveException` outside an active unit of work.
   */
  async append(event: IntegrationEvent): Promise<void> {
    const record: IOutboxRecord = {
      entry: { id: generateUuidV7(), event, appendedAt: this.clock.now() },
      sent: false,
    };
    this.unitOfWork.registerChange(() => {
      this.records.push(record);
    });
  }

  /** Pending entries in append order, up to `limit`; later appends, marks and discards do not change the result. */
  async readPending(limit?: number): Promise<readonly OutboxEntry[]> {
    if (limit !== undefined) assertValidOutboxLimit(limit);
    return this.records
      .filter((record) => !record.sent)
      .slice(0, limit)
      .map((record) => record.entry);
  }

  /** Claims the oldest free entries. Atomic because nothing is awaited between selecting and leasing. */
  async claimPending({ claimant, limit, leaseMs }: IOutboxClaim): Promise<readonly OutboxEntry[]> {
    assertValidOutboxLimit(limit);
    assertValidOutboxLease(leaseMs);
    const now = this.clock.now().getTime();
    const claimed = this.records
      .filter((record) => !record.sent && (record.lease === undefined || record.lease.endsAt <= now))
      .slice(0, limit);
    for (const record of claimed) record.lease = { claimant, endsAt: now + leaseMs };
    return claimed.map((record) => record.entry);
  }

  /** Frees the entries `claimant` still holds. No-op when it holds none. */
  async release(claimant: string): Promise<void> {
    for (const record of this.records) {
      if (record.lease?.claimant === claimant) record.lease = undefined;
    }
  }

  /** Marks the entry sent, so it leaves the pending list. No-op for an unknown id. */
  async markSent(id: string): Promise<void> {
    const record = this.records.find((candidate) => candidate.entry.id === id);
    if (record !== undefined) record.sent = true;
  }

  /** Removes the entry entirely, so the relay does not reprocess it. No-op for an unknown id. */
  async discard(id: string): Promise<void> {
    const index = this.records.findIndex((candidate) => candidate.entry.id === id);
    if (index !== -1) this.records.splice(index, 1);
  }
}