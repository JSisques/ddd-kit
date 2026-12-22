import type { AggregateRoot } from '../aggregate-root/aggregate-root.js';
import type { ValueObject } from '../value-objects/value-object.js';

/**
 * Port of the repositories that can delete, apart from `IWriteRepository` because not every store can:
 * an event store keeps every event. A caller that needs both asks for
 * `IWriteRepository<TId, TAggregate> & IDeleteRepository<TId, TAggregate>`.
 */
export interface IDeleteRepository<TId extends ValueObject<unknown, unknown>, TAggregate extends AggregateRoot<TId>> {
  /**
   * Deletes the aggregate and publishes the events it recorded. It takes the aggregate and not its id,
   * so a stale copy cannot delete a newer one: it throws `VersionConflictException` when the
   * aggregate's version is not the stored one, and then nothing is deleted or published.
   */
  delete(aggregate: TAggregate): Promise<void>;
}
