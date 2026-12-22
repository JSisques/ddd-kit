import type { FilterOperator } from './filter-operator.constants.js';
import type { FilterListValue, FilterSingleValue } from './filter-value.js';

/** A filter that compares the field with one value. */
export interface ISingleValueFilter {
  readonly field: string;
  readonly operator: Exclude<FilterOperator, 'in'>;
  readonly value: FilterSingleValue;
}

/** A filter that looks for the field in a list. */
export interface IListFilter {
  readonly field: string;
  readonly operator: 'in';
  readonly value: FilterListValue;
}

/** One predicate on a field. The operator decides the type of the value: a list with `in`, one value with the rest. */
export type IFilter = ISingleValueFilter | IListFilter;
