import type { IUnitOfWorkChange, UnitOfWorkChange } from './in-memory-unit-of-work.js';

/** A change of an in-memory adapter, tagged so the adapter finds its own pending writes to one place. */
export interface IStagedChange<TValue> extends IUnitOfWorkChange {
  readonly owner: object;
  /** The stream or stored entry the change writes. */
  readonly target: string;
  readonly value: TValue;
}

/** What `owner` staged for `target` among `changes`, oldest first. */
export function stagedValues<TValue>(changes: readonly UnitOfWorkChange[], owner: object, target: string): TValue[] {
  return changes
    .filter(
      (change): change is IStagedChange<TValue> =>
        typeof change === 'object' &&
        'owner' in change &&
        change.owner === owner &&
        'target' in change &&
        change.target === target,
    )
    .map((change) => change.value);
}
