import { AsyncLocalStorage } from 'node:async_hooks';

import type { IUnitOfWork } from '../../application/persistence/unit-of-work.js';
import { UnitOfWorkNotActiveException } from './unit-of-work-not-active.exception.js';

/** A change that takes part in the commit of the outermost run. */
export interface IUnitOfWorkChange {
  /**
   * Runs for every change before any commit; a throw discards the whole unit. `earlier` holds the
   * changes that commit before this one, so a version check can count the writes of the same unit.
   */
  check?(earlier: readonly UnitOfWorkChange[]): void;
  /**
   * Applies the change. `run` awaits an asynchronous one and rejects when it fails. Keep it synchronous
   * when you can: while `run` waits, other code sees the unit half committed.
   */
  commit: (() => void) | (() => Promise<void>);
  /** Runs once every change of the unit has committed, outside the unit's scope. */
  afterCommit?(): Promise<void>;
}

/** What `registerChange` takes: a change object, or just its commit. */
export type UnitOfWorkChange = IUnitOfWorkChange['commit'] | IUnitOfWorkChange;

/** The changes of one `run`; closed once its work settles, so late code cannot add to it. */
interface IScope {
  readonly changes: UnitOfWorkChange[];
  open: boolean;
  /** The run this one joins; undefined for a top-level run. */
  readonly outer: IScope | undefined;
}

/**
 * In-memory unit of work for tests and prototypes, in the same spirit as the in-memory buses and
 * repositories: one process, nothing survives a restart. The real "aggregate and its outbox
 * entries in one transaction" adapter ships with the event store (0.4.0, ADR-0015).
 *
 * Each `run` owns its scope, carried with `AsyncLocalStorage` (`node:async_hooks`), so overlapping
 * runs never see each other's changes. When the work resolves, every `check` runs, then the changes
 * commit in registration order (an asynchronous one is awaited before the next), then the `afterCommit` actions run one by one; when the work or a
 * check throws, the scope's changes are discarded and the error is rethrown unchanged. A commit
 * that itself throws or rejects propagates after the changes already committed in that scope; the remaining
 * changes of the scope do not run, and no `afterCommit` does. A failing `afterCommit` undoes
 * nothing and does not stop the next ones: `run` then rejects with its error, or with an
 * `AggregateError` when several failed.
 *
 * A `run` inside another one joins it: when the inner work resolves, its changes pass to the outer
 * scope and are checked, committed or discarded with it; when the inner work throws, only its own changes are
 * discarded. Await the inner run: one that ends with changes after the outer run has settled
 * rejects with `UnitOfWorkNotActiveException`. A run started once every outer run has settled is a
 * top-level one.
 */
export class InMemoryUnitOfWork implements IUnitOfWork {
  private readonly scopes = new AsyncLocalStorage<IScope>();

  /**
   * Adds a change to the transaction the current `run` is executing. Throws
   * `UnitOfWorkNotActiveException` outside any running work: a silent no-op would hide a wiring
   * bug.
   */
  registerChange(change: UnitOfWorkChange): void {
    const scope = this.scopes.getStore();
    if (scope?.open !== true) throw new UnitOfWorkNotActiveException();
    scope.changes.push(change);
  }

  /**
   * The changes not committed yet of the running scope and the ones it joins, outer first, so
   * adapters can read their own writes. Undefined outside any running work.
   */
  pendingChanges(): readonly UnitOfWorkChange[] | undefined {
    let scope = this.scopes.getStore();
    if (scope?.open !== true) return undefined;
    const changes: UnitOfWorkChange[] = [];
    for (; scope !== undefined; scope = scope.outer) changes.unshift(...scope.changes);
    return changes;
  }

  async run<T>(work: () => T | Promise<T>): Promise<T> {
    let outer = this.scopes.getStore();
    while (outer?.open === false) outer = outer.outer;
    const scope: IScope = { changes: [], open: true, outer };
    let result: T;
    try {
      result = await this.scopes.run(scope, work);
    } finally {
      scope.open = false;
    }
    if (outer === undefined) {
      await this.commit(scope.changes);
    } else if (scope.changes.length > 0) {
      if (!outer.open) throw new UnitOfWorkNotActiveException();
      outer.changes.push(...scope.changes);
    }
    return result;
  }

  private async commit(changes: readonly UnitOfWorkChange[]): Promise<void> {
    for (const [index, change] of changes.entries()) {
      if (typeof change !== 'function') change.check?.(changes.slice(0, index));
    }
    for (const change of changes) {
      const done = typeof change === 'function' ? change() : change.commit();
      // Awaiting a synchronous change too would let other code run between two commits.
      if (done instanceof Promise) await done;
    }
    const errors: unknown[] = [];
    for (const change of changes) {
      if (typeof change === 'function') continue;
      try {
        await change.afterCommit?.();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length === 1) throw errors[0];
    if (errors.length > 1) throw new AggregateError(errors, 'Several after-commit actions failed');
  }
}
