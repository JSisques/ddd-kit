import type { AggregateRoot } from '../aggregate-root/aggregate-root.js';
import type { ValueObject } from '../value-objects/value-object.js';

/** Write port: only `save` and `findById`. The repositories that can delete also implement `IDeleteRepository`. */
export interface IWriteRepository<TId extends ValueObject<unknown, unknown>, TAggregate extends AggregateRoot<TId>> {
  save(aggregate: TAggregate): Promise<void>;
  findById(id: TId): Promise<TAggregate | null>;
}
