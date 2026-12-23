import type { IFilter } from '../filter/filter.js';
import type { FilterValue } from '../filter/filter-value.js';
import type { IPagination } from '../pagination/pagination.js';
import type { ISort } from '../sort/sort.js';

interface ICriteriaProps {
  filters?: readonly IFilter[];
  sorts?: readonly ISort[];
  pagination?: IPagination | null;
}

/** Own copy of a value. A list is also frozen; a `Date` cannot be. */
const copyValue = (value: FilterValue): FilterValue => {
  if (value instanceof Date) return new Date(value.getTime());
  return Array.isArray(value) ? Object.freeze([...(value as readonly (string | number)[])]) : value;
};

// The cast is safe: the copy keeps the operator and the type of the value.
const copyFilter = (filter: IFilter): IFilter => Object.freeze({ ...filter, value: copyValue(filter.value) } as IFilter);

const assertPositiveInteger = (name: string, value: number): void => {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new RangeError(`Criteria: ${name} must be a positive integer, got ${value}`);
  }
};

/**
 * Immutable query description: it copies and freezes the filters, their values and the sorts it is
 * given. Every `add*` / `paginate` method returns a new instance. Throws a
 * `RangeError` when the page or the page size is not a positive safe integer.
 */
export class Criteria {
  readonly filters: readonly IFilter[];
  readonly sorts: readonly ISort[];
  readonly pagination: IPagination | null;

  constructor(props: ICriteriaProps = {}) {
    if (props.pagination) {
      assertPositiveInteger('page', props.pagination.page);
      assertPositiveInteger('pageSize', props.pagination.pageSize);
    }
    this.filters = Object.freeze((props.filters ?? []).map(copyFilter));
    this.sorts = Object.freeze((props.sorts ?? []).map((sort) => Object.freeze({ ...sort })));
    this.pagination = props.pagination ? Object.freeze({ ...props.pagination }) : null;
    Object.freeze(this);
  }

  addFilter(filter: IFilter): Criteria {
    return new Criteria({ ...this, filters: [...this.filters, filter] });
  }

  addSort(sort: ISort): Criteria {
    return new Criteria({ ...this, sorts: [...this.sorts, sort] });
  }

  paginate(pagination: IPagination): Criteria {
    return new Criteria({ ...this, pagination });
  }
}
