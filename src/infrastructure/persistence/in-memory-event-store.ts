import type { DomainEvent } from '../../domain/events/domain-event.js';
import type { IEventStore, IStoredEvent } from '../../domain/events/event-store.js';
import { VersionConflictException } from '../../domain/repositories/version-conflict.exception.js';
import type { InMemoryUnitOfWork, UnitOfWorkChange } from './in-memory-unit-of-work.js';
import { type IStagedChange, stagedValues } from './staged-values.js';

/** An append waiting for the commit. */
interface IStagedAppend {
  /** The stream version the append was checked against. */
  readonly expectedVersion: number;
  readonly events: readonly DomainEvent[];
}

/**
 * In-memory event store for tests and prototypes, in the same spirit as the in-memory unit of work
 * and repositories: one process, nothing survives a restart.
 *
 * Each stream keeps its events in append order and its stored version is the last event's
 * `aggregateVersion` (0 for a stream never written). `append` checks `expectedVersion` against it
 * before storing anything and rejects with `VersionConflictException` on a mismatch, then rejects
 * with `RangeError` a batch whose versions are not consecutive from `expectedVersion + 1`. Every appended batch
 * gets consecutive monotonic positions, so `readAll` returns the events of every stream in one
 * global order: by position, and within a batch in append order. The records are frozen, so a reader
 * cannot change that order.
 *
 * With a unit of work, an `append` made inside a run is stored when the outermost run commits. Until
 * then only that run reads it, and `readAll` returns committed events only. Positions are given at
 * commit, and if another write moved the stream in between, the run rejects with
 * `VersionConflictException` and stores nothing.
 */
export class InMemoryEventStore implements IEventStore {
  private readonly streams = new Map<string, DomainEvent[]>();
  private readonly global: IStoredEvent[] = [];
  private lastPosition = 0;

  constructor(private readonly unitOfWork?: InMemoryUnitOfWork) {}

  async append(stream: string, events: readonly DomainEvent[], expectedVersion: number): Promise<void> {
    const pending = this.unitOfWork?.pendingChanges();
    const storedVersion = this.view(stream, pending).at(-1)?.aggregateVersion ?? 0;
    if (expectedVersion !== storedVersion) {
      throw new VersionConflictException(stream, storedVersion, expectedVersion);
    }
    for (const [index, event] of events.entries()) {
      const nextVersion = expectedVersion + 1 + index;
      if (event.aggregateVersion !== nextVersion) {
        throw new RangeError(
          `Event aggregateVersion in stream ${stream} must be ${nextVersion}, got ${event.aggregateVersion}`,
        );
      }
    }
    if (this.unitOfWork === undefined || pending === undefined) {
      this.store(stream, events);
      return;
    }
    this.unitOfWork.registerChange(this.stage(stream, { expectedVersion, events: [...events] }));
  }

  async read(stream: string, fromVersion: number): Promise<DomainEvent[]> {
    const events = this.view(stream, this.unitOfWork?.pendingChanges());
    return events.filter((event) => event.aggregateVersion >= fromVersion);
  }

  async readAll(afterPosition: number): Promise<IStoredEvent[]> {
    return this.global.filter((stored) => stored.position > afterPosition);
  }

  /** The stream as the running work sees it: what it was staged on, followed by what it staged. */
  private view(stream: string, pending: readonly UnitOfWorkChange[] = []): readonly DomainEvent[] {
    const stored = this.streams.get(stream) ?? [];
    const staged = stagedValues<IStagedAppend>(pending, this, stream);
    const [first] = staged;
    if (first === undefined) return stored;
    return [
      ...stored.filter((event) => event.aggregateVersion <= first.expectedVersion),
      ...staged.flatMap((append) => append.events),
    ];
  }

  private stage(stream: string, append: IStagedAppend): IStagedChange<IStagedAppend> {
    return {
      owner: this,
      target: stream,
      value: append,
      check: (earlier) => {
        const storedVersion = this.view(stream, earlier).at(-1)?.aggregateVersion ?? 0;
        if (append.expectedVersion !== storedVersion) {
          throw new VersionConflictException(stream, storedVersion, append.expectedVersion);
        }
      },
      commit: () => this.store(stream, append.events),
    };
  }

  private store(stream: string, events: readonly DomainEvent[]): void {
    const stored = this.streams.get(stream) ?? [];
    for (const event of events) {
      stored.push(event);
      this.lastPosition += 1;
      this.global.push(Object.freeze({ event, position: this.lastPosition }));
    }
    this.streams.set(stream, stored);
  }
}