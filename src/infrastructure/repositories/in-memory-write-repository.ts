import type { IEventBus } from '../../application/events/event-bus.js';
import type { IHandledMessage } from '../../application/execution-context/execution-context.js';
import { currentHandledMessage, runWithMessage } from '../../application/execution-context/execution-context-store.js';
import type { AggregateRoot } from '../../domain/aggregate-root/aggregate-root.js';
import type { DomainEvent } from '../../domain/events/domain-event.js';
import { VersionConflictException } from '../../domain/repositories/version-conflict.exception.js';
import type { IWriteRepository } from '../../domain/repositories/write.repository.js';
import type { ValueObject } from '../../domain/value-objects/value-object.js';
import type { InMemoryUnitOfWork, UnitOfWorkChange } from '../persistence/in-memory-unit-of-work.js';
import { type IStagedChange, stagedValues } from '../persistence/staged-values.js';
import { storageKey } from './storage-key.js';

export interface IInMemoryWriteRepositoryOptions<TAggregate, TSnapshot> {
  /** Receives the events each saved aggregate recorded. */
  eventBus: IEventBus;
  /** Captures the state to store. Return a new value: the repository keeps it as it is. */
  toSnapshot(aggregate: TAggregate): TSnapshot;
  /** Rebuilds an aggregate from a stored snapshot at the stored version. */
  fromSnapshot(snapshot: TSnapshot, version: number): TAggregate;
  /** Holds the writes made inside its runs until they commit. Without it they apply at once. */
  unitOfWork?: InMemoryUnitOfWork;
}

/**
 * Stamps the envelope of a recorded event with the ambient handled message: the event takes the
 * context's `correlationId` and the handled message's id as `causationId`. A context that does not
 * travel with a bus dispatch has no message id, so it leaves the event's `causationId` as it was
 * recorded. The envelope fields are readonly by design (an event keeps the envelope it was recorded
 * with), so this contained cast is the single place in the kit that rewrites a recorded event, and
 * it only runs while a message is being handled.
 */
function stampEventEnvelope(event: DomainEvent, handled: IHandledMessage): void {
  const envelope = event as { correlationId: string; causationId: string | null };
  envelope.correlationId = handled.context.correlationId;
  if (handled.messageId !== null) envelope.causationId = handled.messageId;
}

interface IStored<TSnapshot> {
  readonly snapshot: TSnapshot;
  readonly version: number;
}

/** A save or delete waiting for the commit. */
interface IStagedWrite<TSnapshot> {
  /** The stored version the write was based on. */
  readonly expectedVersion: number;
  /** What the write leaves stored; undefined for a delete. */
  readonly next: IStored<TSnapshot> | undefined;
}

/**
 * Write repository for tests and prototypes: one process, nothing survives a restart.
 *
 * `save` accepts an aggregate only when its `version` is the stored one (0 for an id never stored) and
 * stores it at the next version, which the instance takes too, so it can be saved again; otherwise it
 * throws `VersionConflictException`. After storing, it publishes the recorded events on the event bus and then clears them. When a message is being
 * handled, the recorded events take its context's `correlationId` and its id as `causationId`
 * before publishing; outside handling they keep the envelope they were recorded with. If the bus
 * throws, the aggregate stays stored and keeps its events: saving the same instance again publishes
 * them all again, so handlers must be idempotent. A reloaded aggregate no longer has them; events that
 * must not be lost go through the outbox, inside the unit of work. A real repository must behave the
 * same on version conflicts.
 *
 * With a `unitOfWork`, a `save` or `delete` made inside a run is applied when the outermost run
 * commits, and until then only that run finds it. The state is captured and the events are stamped
 * and cleared from the aggregate at `save`; they are published after the commit, in the context of
 * the message handled at `save`. If another write got there first, the run rejects with
 * `VersionConflictException` and stores nothing. After a run that failed, discard the aggregates it
 * saved and load them again. A publish that fails rejects the run, but the aggregate stays stored
 * and no longer holds its events, so only what the run appended to the outbox is still delivered.
 */
export class InMemoryWriteRepository<
  TId extends ValueObject<unknown, unknown>,
  TAggregate extends AggregateRoot<TId>,
  TSnapshot,
> implements IWriteRepository<TId, TAggregate> {
  private readonly stored = new Map<string, IStored<TSnapshot>>();

  constructor(private readonly options: IInMemoryWriteRepositoryOptions<TAggregate, TSnapshot>) {}

  async save(aggregate: TAggregate): Promise<void> {
    const key = storageKey(aggregate.id);
    const { unitOfWork, eventBus } = this.options;
    const pending = unitOfWork?.pendingChanges();
    const storedVersion = this.current(key, pending)?.version ?? 0;
    if (aggregate.version !== storedVersion) {
      throw new VersionConflictException(key, storedVersion, aggregate.version);
    }
    const next = { snapshot: this.options.toSnapshot(aggregate), version: storedVersion + 1 };
    const events = aggregate.peekDomainEvents();
    const handled = currentHandledMessage();
    if (handled !== undefined) {
      for (const event of events) stampEventEnvelope(event, handled);
    }
    if (unitOfWork === undefined || pending === undefined) {
      this.stored.set(key, next);
      aggregate.restoreVersion(next.version);
      await eventBus.publish(events);
      aggregate.clearDomainEvents(events.length);
      return;
    }
    // The commit runs outside the handling of this message, so its context is restored for the handlers.
    const publish = async (): Promise<void> => {
      await (handled === undefined
        ? eventBus.publish(events)
        : runWithMessage(handled, () => eventBus.publish(events)));
    };
    unitOfWork.registerChange({ ...this.stage(key, { expectedVersion: storedVersion, next }), afterCommit: publish });
    aggregate.restoreVersion(next.version);
    aggregate.clearDomainEvents();
  }

  async findById(id: TId): Promise<TAggregate | null> {
    const stored = this.current(storageKey(id), this.options.unitOfWork?.pendingChanges());
    return stored === undefined ? null : this.options.fromSnapshot(stored.snapshot, stored.version);
  }

  async delete(id: TId): Promise<void> {
    const key = storageKey(id);
    const { unitOfWork } = this.options;
    const pending = unitOfWork?.pendingChanges();
    if (unitOfWork === undefined || pending === undefined) {
      this.stored.delete(key);
      return;
    }
    const expectedVersion = this.current(key, pending)?.version ?? 0;
    unitOfWork.registerChange(this.stage(key, { expectedVersion, next: undefined }));
  }

  /** What is stored under `key` as the running work sees it: its latest staged write wins. */
  private current(key: string, pending: readonly UnitOfWorkChange[] = []): IStored<TSnapshot> | undefined {
    const staged = stagedValues<IStagedWrite<TSnapshot>>(pending, this, key).at(-1);
    return staged === undefined ? this.stored.get(key) : staged.next;
  }

  private stage(key: string, write: IStagedWrite<TSnapshot>): IStagedChange<IStagedWrite<TSnapshot>> {
    return {
      owner: this,
      target: key,
      value: write,
      check: (earlier) => {
        const storedVersion = this.current(key, earlier)?.version ?? 0;
        if (write.expectedVersion !== storedVersion) {
          throw new VersionConflictException(key, storedVersion, write.expectedVersion);
        }
      },
      commit: () => {
        if (write.next === undefined) this.stored.delete(key);
        else this.stored.set(key, write.next);
      },
    };
  }
}
