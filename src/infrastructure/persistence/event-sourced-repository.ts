import type { IClock } from '../../application/clock/clock.js';
import { currentHandledMessage } from '../../application/execution-context/execution-context-store.js';
import { EventSourcedAggregateRoot } from '../../domain/aggregate-root/event-sourced-aggregate-root.js';
import type { DomainEvent } from '../../domain/events/domain-event.js';
import type { IEventStore } from '../../domain/events/event-store.js';
import type { ISnapshotPolicy } from '../../domain/events/snapshot-policy.js';
import type { ISnapshot, ISnapshotStore } from '../../domain/events/snapshot-store.js';
import type { IWriteRepository } from '../../domain/repositories/write.repository.js';
import type { ValueObject } from '../../domain/value-objects/value-object.js';
import { SystemClock } from '../clock/system-clock.js';
import { stampEventEnvelopes } from '../execution-context/stamp-event-envelopes.js';
import { storageKey } from '../repositories/storage-key.js';

const DEFAULT_SNAPSHOT_SCHEMA_VERSION = 1;

/**
 * The snapshot wiring of the repository ([ADR-0015](../../../docs/decisions/0015-persistence-unit-of-work-event-store-and-snapshots.md)),
 * grouped so snapshots are configured all at once or not at all. The `serialize`/`restore` callbacks
 * own the shape of the stored state, which stays opaque to the domain: the repository stores it in
 * the snapshot and hands it back on load.
 */
export interface ISnapshotOptions<TAggregate> {
  /** The snapshot store that keeps the latest snapshot of each stream. */
  store: ISnapshotStore;
  /** Decides when `save` takes a snapshot, from the events recorded since the last snapshot. */
  policy: ISnapshotPolicy;
  /**
   * Version of the shape `serialize` writes and `restore` reads. Raise it whenever that shape changes:
   * a stored snapshot with another version is ignored, so the aggregate loads by full replay and a
   * later save replaces the snapshot. Defaults to 1.
   */
  schemaVersion?: number;
  /** Flattens the aggregate's state into the shape the snapshot stores. */
  serialize(aggregate: TAggregate): unknown;
  /** Restores a stored state into an aggregate built by `create`, before replaying the later events. */
  restore(aggregate: TAggregate, state: unknown): void;
  /**
   * Supplies the present stamped into the snapshot's `takenAt`. Defaults to the system clock, so
   * existing usage keeps working; inject a `FixedClock` to make the stamp deterministic in tests.
   */
  clock?: IClock;
  /**
   * Optional hook invoked with the caught error whenever a snapshot cannot be taken by `save` or
   * loaded and restored by `findById`, before the error is swallowed, so failures stay observable. The
   * hook must not affect either: an error thrown by the hook — or a rejected promise it returns, for
   * an async hook — is swallowed too.
   */
  onSnapshotError?: (error: unknown) => void;
}

export interface IEventSourcedRepositoryOptions<TId, TAggregate> {
  /**
   * Name of the aggregate type, the same one its events carry in `aggregateType`. It is part of the
   * stream name, so each type needs its own, and changing it leaves the stored streams and snapshots behind.
   */
  aggregateType: string;
  /** The event store that keeps the aggregate's stream. */
  eventStore: IEventStore;
  /** Builds an empty aggregate for an id; `findById` rehydrates the returned instance. */
  create(aggregateId: TId): TAggregate;
  /**
   * Optional snapshots: when present, `findById` restores the latest snapshot of the stream and
   * replays only the events after it, and `save` takes a snapshot per the policy after a successful
   * append. Without it the repository loads the whole stream and never snapshots.
   */
  snapshot?: ISnapshotOptions<TAggregate>;
}

/**
 * Generic write repository for event-sourced aggregates ([ADR-0015](../../../docs/decisions/0015-persistence-unit-of-work-event-store-and-snapshots.md)):
 * it stores only events, never state. `findById` reads the whole stream (named after the
 * aggregate type and the storage key of the id, so two types can share an id and a store)
 * and rehydrates a new aggregate built by `create`, which carries the stored version; an id with no
 * stored events loads as `null`. `save` appends the recorded events with the loaded version as the
 * expected version and clears them only once the append succeeded, so a rejected save keeps its
 * events for a reload-and-retry. An event recorded while the append is pending also stays, for the
 * next save. The loaded version is `version - recorded events`: `apply` bumps
 * the version with each recorded event and rehydrated events are never recorded, so this is the
 * version the aggregate had when it was loaded (0 for a new one). Concurrency is the store's job: `IEventStore.append` rejects
 * with `VersionConflictException` when the stream is not at the expected version and stores nothing.
 * While a message is being handled, the events take its context's `correlationId` and its id as
 * `causationId` before they are appended.
 * Saving does not publish on the event bus: the store keeps every event in one global order, which
 * is what the projections read ([ADR-0019](../../../docs/decisions/0019-projections-rebuild-from-the-global-stream-sagas-wait-for-design.md)).
 * It does not implement `IDeleteRepository`: `IEventStore` has no delete operation and ADR-0015
 * defines no tombstone.
 *
 * The unit of work belongs to the stores, not to this repository: with an `InMemoryEventStore` (and
 * `InMemorySnapshotStore`) that has one, a `save` inside a run only stages the append and the
 * snapshot, and clears the events once staged. They are stored when the run commits; after a run
 * that failed, discard the aggregate and load it again.
 *
 * With the optional `snapshot` option, `findById` restores the latest snapshot of the stream and
 * replays only the events after it (`read` is inclusive, so from `version + 1`), and `save` takes a
 * snapshot per the policy after a successful append. Snapshots only skip replay: the event store
 * stays the source of truth, and the expected version stays correct because the rehydrated
 * aggregate carries the snapshot's version. A snapshot
 * with another `schemaVersion` is ignored. When the snapshot cannot be loaded or restored, `findById`
 * reports the error to `snapshot.onSnapshotError` and replays the whole stream. On `save`, the snapshot step is best-effort: it runs after the
 * events are durable, so any failure in it (`serialize`, the store's load or save) is swallowed and
 * never turns the committed save into a reported failure — the events stay the source of truth and
 * the next save simply takes no snapshot from a failed one. An aggregate that recorded another event
 * while the save was pending is not snapshotted: its state is ahead of the stored stream. When configured, the caught error is
 * reported to the optional `snapshot.onSnapshotError` hook before being swallowed, and the containment
 * covers async hooks too: a rejected promise returned by the hook is swallowed as well, never becoming
 * an unhandled rejection outside `save()`.
 */
export class EventSourcedRepository<
  TId extends ValueObject<unknown, unknown>,
  TAggregate extends EventSourcedAggregateRoot<TId>,
> implements IWriteRepository<TId, TAggregate>
{
  constructor(private readonly options: IEventSourcedRepositoryOptions<TId, TAggregate>) {}

  async save(aggregate: TAggregate): Promise<void> {
    const stream = this.streamOf(aggregate.id);
    const events: readonly DomainEvent[] = aggregate.peekDomainEvents();
    stampEventEnvelopes(events, currentHandledMessage());
    await this.options.eventStore.append(stream, events, aggregate.version - events.length);
    aggregate.clearDomainEvents(events.length);
    await this.takeSnapshotIfDue(stream, aggregate);
  }

  async findById(id: TId): Promise<TAggregate | null> {
    const stream = this.streamOf(id);
    const restored = await this.restoreFromSnapshot(id, stream);
    if (restored !== null) {
      // `read` is inclusive, so replay resumes after the version the snapshot represents.
      restored.rehydrate(await this.options.eventStore.read(stream, restored.version + 1));
      return restored;
    }
    const events = await this.options.eventStore.read(stream, 0);
    if (events.length === 0) {
      return null;
    }
    const aggregate = this.options.create(id);
    aggregate.rehydrate(events);
    return aggregate;
  }

  private streamOf(id: TId): string {
    return `${this.options.aggregateType}:${storageKey(id)}`;
  }

  /**
   * The aggregate as its latest snapshot left it, or null when there is none or it cannot be used.
   * The events are the source of truth, so a failure is reported and the caller replays the whole
   * stream on a fresh aggregate: `restore` may have changed this one before it threw.
   */
  private async restoreFromSnapshot(id: TId, stream: string): Promise<TAggregate | null> {
    const snapshots = this.options.snapshot;
    if (snapshots === undefined) {
      return null;
    }
    try {
      const snapshot = await loadCurrentSnapshot(snapshots, stream);
      if (snapshot === null) {
        return null;
      }
      const aggregate = this.options.create(id);
      snapshots.restore(aggregate, snapshot.state);
      EventSourcedAggregateRoot.restoreVersion(aggregate, snapshot.version);
      return aggregate;
    } catch (error) {
      reportSnapshotError(snapshots, error);
      return null;
    }
  }

  /**
   * Takes the snapshot when the policy is due. Best-effort: it runs after `save` appended the events
   * and cleared the buffer, so the save is already committed; a failure of `serialize`, the store's
   * load or the store's save is swallowed on purpose so a snapshot failure never rejects the save
   * (a retry could not re-append the already-durable events). When `onSnapshotError` is configured,
   * the caught error is reported to it first; a throw from the hook — or a rejected promise returned
   * by an async hook — is swallowed too.
   */
  private async takeSnapshotIfDue(stream: string, aggregate: TAggregate): Promise<void> {
    const snapshots = this.options.snapshot;
    if (snapshots === undefined) {
      return;
    }
    try {
      const last = await loadCurrentSnapshot(snapshots, stream);
      if (aggregate.peekDomainEvents().length > 0) {
        // The state already includes events that are not stored; a later save takes the snapshot.
        return;
      }
      const eventsSinceLastSnapshot = aggregate.version - (last?.version ?? 0);
      if (!snapshots.policy.shouldSnapshot(eventsSinceLastSnapshot)) {
        return;
      }
      await snapshots.store.save({
        stream,
        version: aggregate.version,
        schemaVersion: schemaVersionOf(snapshots),
        state: snapshots.serialize(aggregate),
        takenAt: (snapshots.clock ?? new SystemClock()).now(),
      });
    } catch (error) {
      // Snapshots are a pure optimization; the appended events are already durable.
      reportSnapshotError(snapshots, error);
    }
  }
}

function schemaVersionOf<TAggregate>(snapshots: ISnapshotOptions<TAggregate>): number {
  return snapshots.schemaVersion ?? DEFAULT_SNAPSHOT_SCHEMA_VERSION;
}

/** The latest snapshot of the stream, or null when there is none or its state has another shape. */
async function loadCurrentSnapshot<TAggregate>(
  snapshots: ISnapshotOptions<TAggregate>,
  stream: string,
): Promise<ISnapshot | null> {
  const snapshot = await snapshots.store.load(stream);
  return snapshot?.schemaVersion === schemaVersionOf(snapshots) ? snapshot : null;
}

function schemaVersionOf<TAggregate>(snapshots: ISnapshotOptions<TAggregate>): number {
  return snapshots.schemaVersion ?? DEFAULT_SNAPSHOT_SCHEMA_VERSION;
}

/** The latest snapshot of the stream, or null when there is none or its state has another shape. */
async function loadCurrentSnapshot<TAggregate>(
  snapshots: ISnapshotOptions<TAggregate>,
  stream: string,
): Promise<ISnapshot | null> {
  const snapshot = await snapshots.store.load(stream);
  return snapshot?.schemaVersion === schemaVersionOf(snapshots) ? snapshot : null;
}

function reportSnapshotError<TAggregate>(snapshots: ISnapshotOptions<TAggregate>, error: unknown): void {
  try {
    const reported: unknown = snapshots.onSnapshotError?.(error);
    if (isThenable(reported)) {
      // Contain an async hook rejection too, keeping the best-effort guarantee.
      reported.then(undefined, () => undefined);
    }
  } catch {
    // The hook must never change the outcome of the save or the load.
  }
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return typeof value === 'object' && value !== null && 'then' in value && typeof value.then === 'function';
}