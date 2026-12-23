import type { Criteria } from '../../domain/querying/criteria/criteria.js';
import type { IFilter } from '../../domain/querying/filter/filter.js';
import type { ISort } from '../../domain/querying/sort/sort.js';

const encode = encodeURIComponent;

const filterValues = ({ field, operator, value }: IFilter): readonly (string | number | boolean | Date)[] => {
  if (value === null) throw new TypeError(`Filter on "${field}": null cannot be written in a query string`);
  if (operator === 'in') {
    if (!Array.isArray(value)) throw new TypeError(`Filter on "${field}": in needs a list of values`);
    if (value.length === 0) {
      throw new TypeError(`Filter on "${field}": an empty list cannot be written in a query string`);
    }
    return value;
  }
  if (Array.isArray(value)) throw new TypeError(`Filter on "${field}": only in takes a list of values`);
  return [value as string | number | boolean | Date];
};

const writeValue = (value: string | number | boolean | Date): string =>
  encode(value instanceof Date ? value.toISOString() : String(value));

/** `]` closes the field in `filter[<field>]`, also when it is percent-encoded. */
const filterField = ({ field }: IFilter): string => {
  if (field === '' || field.includes(']')) {
    throw new TypeError(`Filter on "${field}": the field name cannot be written in a query string`);
  }
  return encode(field);
};

/** `,` separates sorts, and a leading `-` means descending, so an ascending sort cannot start with it. */
const writeSort = ({ field, direction }: ISort): string => {
  if (field === '' || field.includes(',') || (direction === 'asc' && field.startsWith('-'))) {
    throw new TypeError(`Sort on "${field}": the field name cannot be written in a query string`);
  }
  return `${direction === 'desc' ? '-' : ''}${encode(field)}`;
};

/**
 * Writes a `Criteria` as a query string without the leading `?` (ADR-0008):
 * `filter[<field>][<operator>]=<value>` (repeated for each value of `in`), `sort=-createdAt,name`,
 * `page` and `pageSize`. Dates are written as ISO 8601. Throws `TypeError` for what the
 * format cannot express: a null value, an empty `in` list, or a field name that would read back as another.
 */
export function criteriaToQueryString(criteria: Criteria): string {
  const parts = criteria.filters.flatMap((filter) => {
    const key = `filter[${filterField(filter)}][${filter.operator}]`;
    return filterValues(filter).map((value) => `${key}=${writeValue(value)}`);
  });
  if (criteria.sorts.length > 0) {
    parts.push(`sort=${criteria.sorts.map(writeSort).join(',')}`);
  }
  if (criteria.pagination !== null) {
    parts.push(`page=${criteria.pagination.page}`, `pageSize=${criteria.pagination.pageSize}`);
  }
  return parts.join('&');
}
