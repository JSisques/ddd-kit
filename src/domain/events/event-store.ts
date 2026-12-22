import type { DomainEvent } from './domain-event.js';

/**
 * A stored event together with its position in the global order: a monotonic number the store
 * assigns to each appended event (consecutive within one append batch), so `readAll` can return
 * the events of every stream in one global order and resume from a known position.
 */
export interface IStoredEvent {
  event: DomainEvent;
  /** Monotonic position in the global order, greater than 0, assigned by the store when the event is appended. */
  position: number;
}

/**
 * Event store port ([ADR-0015](../../../docs/decisions/0015-persistence-unit-of-work-event-store-and-snapshots.md)):
 * the storage of event-sourced aggregates as streams of `DomainEvent`. `append` is the only write
 * path and carries optimistic concurrency: it rejects with `VersionConflictException` when the stream
 * is not at `expectedVersion`. `read` replays one stream for rehydration and `readAll` feeds the
 * projections with every stream in one global order. Every method is asynchronous, so an adapter can
 * be backed by a real database.
 */
export interface IEventStore {
  /**
   * Appends `events` to `stream` only when the stream is at `expectedVersion` (0 for a stream
   * never written); otherwise rejects with `VersionConflictException` and stores nothing. The
   * events must carry consecutive `aggregateVersion`s starting at `expectedVersion + 1`; any other
   * version, `NaN` included, rejects with `RangeError` and stores nothing. Resolves only once
   * the events are durable: the repository drops them from the aggregate after that.
   */
  append(stream: string, events: readonly DomainEvent[], expectedVersion: number): Promise<void>;

  /**
   * Returns the events of `stream` with `aggregateVersion >= fromVersion`, in stream order
   * (`fromVersion: 0` returns the whole stream); an unknown stream is empty.
   */
  read(stream: string, fromVersion: number): Promise<DomainEvent[]>;

  /**
   * Returns every stored event with `position > afterPosition`, in one global order: by position,
   * the append order the store assigned across streams. The bound is exclusive, so passing the last
   * position consumed returns only the events after it; `0` returns every event.
   */
  readAll(afterPosition: number): Promise<IStoredEvent[]>;
}