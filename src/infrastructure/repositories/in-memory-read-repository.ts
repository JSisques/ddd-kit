import type { Criteria } from '../../domain/querying/criteria/criteria.js';
import { PaginatedResult } from '../../domain/querying/paginated-result.js';
import type { IReadRepository } from '../../domain/repositories/read.repository.js';
import { applyCriteria, type FieldReader } from '../querying/apply-criteria.js';
import { storageKey } from './storage-key.js';

export interface IInMemoryReadRepositoryOptions<TId, TView> {
  /** The id of a view. Value-object ids are compared by their primitives. */
  idOf(view: TView): TId;
  /** How `findByCriteria` reads a field. Defaults to dotted paths such as `author.name`. */
  readField?: FieldReader<TView>;
}

/** Copies plain objects, arrays and dates in depth. Any other value, such as a class instance, is shared. */
function copyData<T>(value: T): T;
function copyData(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item: unknown) => copyData(item));
  if (typeof value !== 'object' || value === null) return value;
  const prototype: unknown = Object.getPrototypeOf(value);
  if (prototype === Date.prototype) return new Date((value as Date).getTime());
  if (prototype !== Object.prototype && prototype !== null) return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, copyData(item)]));
}

/**
 * Read repository for tests and prototypes: one process, nothing survives a restart.
 * Projections fill it with `put` and `remove`; `findByCriteria` uses `applyCriteria`.
 * Views are copied on the way in and out, so changing one never changes the stored view. The copy
 * covers plain objects, arrays and dates; a class instance is stored and returned by reference.
 */
export class InMemoryReadRepository<TId, TView> implements IReadRepository<TId, TView> {
  private readonly views = new Map<string, TView>();

  constructor(private readonly options: IInMemoryReadRepositoryOptions<TId, TView>) {}

  /** Adds the view, or replaces the one with the same id. */
  put(view: TView): void {
    this.views.set(storageKey(this.options.idOf(view)), copyData(view));
  }

  remove(id: TId): void {
    this.views.delete(storageKey(id));
  }

  async findById(id: TId): Promise<TView | null> {
    return copyData(this.views.get(storageKey(id)) ?? null);
  }

  async findByCriteria(criteria: Criteria): Promise<PaginatedResult<TView>> {
    const { items, total, page, pageSize } = applyCriteria([...this.views.values()], criteria, this.options.readField);
    return new PaginatedResult(items.map((view) => copyData(view)), total, page, pageSize);
  }
}
