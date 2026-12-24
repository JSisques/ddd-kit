import { describe, expect, it } from 'vitest';

import { Criteria } from '../../domain/querying/criteria/criteria.js';
import { FilterFieldRegistry } from '../../domain/querying/filter-field-registry/filter-field-registry.js';
import { queryStringToCriteria, type IParseCriteriaOptions } from './query-string-to-criteria.js';

const options: IParseCriteriaOptions = {
  fields: new FilterFieldRegistry({ name: ['eq', 'contains'], total: ['gte', 'in'] }),
  fieldTypes: { total: 'number' },
};

describe('queryStringToCriteria', () => {
  it.each([
    '?filter[name][contains]=ana&filter[total][in]=1&filter[total][in]=2&sort=-name&page=2&pageSize=20',
    new URLSearchParams('filter[name][contains]=ana&filter[total][in]=1&filter[total][in]=2&sort=-name&page=2&pageSize=20'),
  ])('reads a valid query with no issues', (query) => {
    expect(queryStringToCriteria(query, options)).toEqual({
      criteria: new Criteria({
        filters: [
          { field: 'name', operator: 'contains', value: 'ana' },
          { field: 'total', operator: 'in', value: [1, 2] },
        ],
        sorts: [{ field: 'name', direction: 'desc' }],
        pagination: { page: 2, pageSize: 20 },
      }),
      issues: [],
    });
  });

  it('leaves out each wrong filter, reports it, and keeps the valid parameters', () => {
    const query =
      'filter[name]=x&filter[name][like]=x&filter[colour][eq]=red&filter[total][gte]=ten' +
      '&filter[total][in]=1&filter[total][in]=x&filter[name][eq]=ana&sort=name&page=2&pageSize=20';

    expect(queryStringToCriteria(query, options)).toEqual({
      criteria: new Criteria({
        filters: [{ field: 'name', operator: 'eq', value: 'ana' }],
        sorts: [{ field: 'name', direction: 'asc' }],
        pagination: { page: 2, pageSize: 20 },
      }),
      issues: [
        { parameter: 'filter[name]', detail: 'expected filter[<field>][<operator>]', code: 'MALFORMED_FILTER' },
        { parameter: 'filter[name][like]', detail: 'unknown operator "like"', code: 'UNKNOWN_OPERATOR' },
        { parameter: 'filter[colour][eq]', detail: 'Invalid filter field: unknown field "colour"', code: 'UNKNOWN_FIELD' },
        { parameter: 'filter[total][gte]', detail: '"ten" is not a number', code: 'NOT_A_NUMBER' },
        { parameter: 'filter[total][in]', detail: '"x" is not a number', code: 'NOT_A_NUMBER' },
      ],
    });
  });

  it.each([
    ['sort=name,colour', 'Invalid filter field: unknown field "colour"', 'UNKNOWN_FIELD'],
    ['sort=name,', 'empty field in "name,"', 'EMPTY_SORT_FIELD'],
    ['sort=name&sort=total', 'given more than once', 'REPEATED_PARAMETER'],
  ])('leaves out the whole sort of %s', (query, detail, code) => {
    expect(queryStringToCriteria(query, options)).toEqual({
      criteria: new Criteria(),
      issues: [{ parameter: 'sort', detail, code }],
    });
  });

  it.each([
    ['page=0&pageSize=20', { page: 1, pageSize: 20 }, 'page', '"0" is not a positive integer', 'NOT_A_POSITIVE_INTEGER'],
    ['page=3&pageSize=x', { page: 3, pageSize: 25 }, 'pageSize', '"x" is not a positive integer', 'NOT_A_POSITIVE_INTEGER'],
    ['page=3&pageSize=500', { page: 3, pageSize: 25 }, 'pageSize', 'must be at most 100', 'PAGE_SIZE_ABOVE_LIMIT'],
  ])('reads %s as if the wrong parameter were not given', (query, pagination, parameter, detail, code) => {
    expect(queryStringToCriteria(query, { ...options, defaultPageSize: 25, maxPageSize: 100 })).toEqual({
      criteria: new Criteria({ pagination }),
      issues: [{ parameter, detail, code }],
    });
  });

  it.each([
    ['page=3', 'required with page', 'PAGE_SIZE_REQUIRED'],
    ['page=3&pageSize=x', '"x" is not a positive integer', 'NOT_A_POSITIVE_INTEGER'],
    ['page=3&pageSize=500', 'must be at most 100', 'PAGE_SIZE_ABOVE_LIMIT'],
  ])('has no pagination for %s without a default page size', (query, detail, code) => {
    expect(queryStringToCriteria(query, { ...options, maxPageSize: 100 })).toEqual({
      criteria: new Criteria(),
      issues: [{ parameter: 'pageSize', detail, code }],
    });
  });

  it('never returns a page size above the limit, also when the page is wrong', () => {
    const { criteria } = queryStringToCriteria('page=0&pageSize=500', { ...options, defaultPageSize: 25, maxPageSize: 100 });

    expect(criteria.pagination).toEqual({ page: 1, pageSize: 25 });
  });
});
