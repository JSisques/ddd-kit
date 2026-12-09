import type { FilterOperator } from './filter-operator.js';
import type { FilterValue } from './filter-value.js';

export interface IFilter {
  readonly field: string;
  readonly operator: FilterOperator;
  readonly value: FilterValue;
}
