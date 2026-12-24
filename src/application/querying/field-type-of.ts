import type { FilterFieldType } from '../../domain/querying/filter/filter-operators-by-type.constants.js';
import type { IParseCriteriaOptions } from './query-string-to-criteria.js';

/** The type of a field: the one of the registry, else the one of `fieldTypes`, else `string`. */
export const fieldTypeOf = (field: string, { fields, fieldTypes }: IParseCriteriaOptions): FilterFieldType =>
  fields.typeOf(field) ?? fieldTypes?.[field] ?? 'string';
