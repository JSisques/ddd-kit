import type { ISnapshot, ISnapshotStore } from '../../domain/events/snapshot-store.js';
import type { InMemoryUnitOfWork } from './in-memory-unit-of-work.js';
import { type IStagedChange, stagedValues } from './staged-values.js';

/**
 * In-memory snapshot store for tests and prototypes, in the same spirit as the in-memory event
 * store: one process, nothing survives a restart. One snapshot per stream — `save` replaces the
 * previous one, so `load` always returns the latest.
 *
 * It copies the snapshot with `structuredClone` on `save` and on `load`, so changing the state on either
 * side never reaches the stored one. The state must therefore be plain data: a function in it makes
 * `save` reject, and an instance of a class comes back as a plain object.
 *
 * With a unit of work, a `save` made inside a run is stored when the outermost run commits, and until
 * then only that run loads it. Give it the unit of work of the event store: otherwise a rolled-back
 * run leaves a snapshot ahead of its stream.
 */
export class InMemorySnapshotStore implements ISnapshotStore {
  private readonly snapshots = new Map<string, ISnapshot>();

  constructor(private readonly unitOfWork?: InMemoryUnitOfWork) {}

  async load(stream: string): Promise<ISnapshot | null> {
    const staged = stagedValues<ISnapshot>(this.unitOfWork?.pendingChanges() ?? [], this, stream).at(-1);
    return structuredClone(staged ?? this.snapshots.get(stream) ?? null);
  }

  async save(snapshot: ISnapshot): Promise<void> {
    const stored = structuredClone(snapshot);
    const commit = (): void => {
      this.snapshots.set(stored.stream, stored);
    };
    if (this.unitOfWork === undefined || this.unitOfWork.pendingChanges() === undefined) {
      commit();
      return;
    }
    const change: IStagedChange<ISnapshot> = { owner: this, target: stored.stream, value: stored, commit };
    this.unitOfWork.registerChange(change);
  }
}
