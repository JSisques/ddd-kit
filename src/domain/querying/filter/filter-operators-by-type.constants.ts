import type { FilterOperator } from './filter-operator.constants.js';

/** The type of the values of a filterable field. The text of a filter value is converted to it. */
export type FilterFieldType = 'string' | 'number' | 'boolean' | 'date';

/**
 * The operators a field accepts when it is declared only by its type. A string can also use `gt`, `gte`, `lt`
 * and `lte`, but they are not a default, because the order of texts depends on the collation.
 */
export const FILTER_OPERATORS_BY_TYPE = {
  string: ['eq', 'neq', 'in', 'contains'],
  number: ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'in'],
  boolean: ['eq', 'neq'],
  date: ['eq', 'neq', 'gt', 'gte', 'lt', 'lte'],
} as const satisfies Readonly<Record<FilterFieldType, readonly FilterOperator[]>>;
