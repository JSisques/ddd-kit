import type { AggregateRoot } from '../aggregate-root/aggregate-root.js';
import type { ValueObject } from '../value-objects/value-object.js';

/**
 * Write port: `save`, `findById` and `delete`. A repository whose store cannot delete, such as an event
 * store, implements `Omit<IWriteRepository<TId, TAggregate>, 'delete'>`.
 */
export interface IWriteRepository<TId extends ValueObject<unknown, unknown>, TAggregate extends AggregateRoot<TId>> {
  save(aggregate: TAggregate): Promise<void>;
  findById(id: TId): Promise<TAggregate | null>;
  /**
   * Deletes the aggregate and publishes the events it recorded. It takes the aggregate and not its id,
   * so a stale copy cannot delete a newer one: it throws `VersionConflictException` when the
   * aggregate's version is not the stored one, and then nothing is deleted or published.
   */
  delete(aggregate: TAggregate): Promise<void>;
}
