import { hasNul, isYearInRange } from '../../application/querying/convert-filter-text.js';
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

const writeValue = (field: string, value: string | number | boolean | Date): string => {
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new TypeError(`Filter on "${field}": ${value} cannot be written in a query string`);
  }
  if (value instanceof Date && Number.isNaN(value.getTime())) {
    throw new TypeError(`Filter on "${field}": an invalid date cannot be written in a query string`);
  }
  if (value instanceof Date && !isYearInRange(value)) {
    throw new TypeError(`Filter on "${field}": a date outside the years 0001 to 9999 cannot be written in a query string`);
  }
  if (typeof value === 'string' && hasNul(value)) {
    throw new TypeError(`Filter on "${field}": a NUL character cannot be written in a query string`);
  }
  return encode(value instanceof Date ? value.toISOString() : String(value));
};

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
 * `page` and `pageSize`. Dates are written as ISO 8601. Throws `TypeError` for a criteria the format
 * cannot express: a null value, an empty `in` list, a field filtered twice with the same operator, a
 * non-finite number, an invalid date or one outside the years 0001 to 9999, a text with a NUL character,
 * or a field name the server cannot read back.
 */
export function criteriaToQueryString(criteria: Criteria): string {
  const keys = new Set<string>();
  const parts = criteria.filters.flatMap((filter) => {
    const key = `filter[${filterField(filter)}][${filter.operator}]`;
    // A repeated key is read back as one `in` list, or rejected.
    if (keys.has(key)) {
      throw new TypeError(
        `Filter on "${filter.field}": "${filter.operator}" is used more than once, which a query string cannot express`,
      );
    }
    keys.add(key);
    return filterValues(filter).map((value) => `${key}=${writeValue(filter.field, value)}`);
  });
  if (criteria.sorts.length > 0) {
    parts.push(`sort=${criteria.sorts.map(writeSort).join(',')}`);
  }
  if (criteria.pagination !== null) {
    const { page, pageSize } = criteria.pagination;
    parts.push(`page=${page}`, `pageSize=${pageSize}`);
  }
  return parts.join('&');
}
