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
        { parameter: 'filter[name]', detail: 'expected filter[<field>][<operator>]' },
        { parameter: 'filter[name][like]', detail: 'unknown operator "like"' },
        { parameter: 'filter[colour][eq]', detail: 'Invalid filter field: unknown field "colour"' },
        { parameter: 'filter[total][gte]', detail: '"ten" is not a number' },
        { parameter: 'filter[total][in]', detail: '"x" is not a number' },
      ],
    });
  });

  it.each([
    ['sort=name,colour', 'Invalid filter field: unknown field "colour"'],
    ['sort=name,', 'empty field in "name,"'],
    ['sort=name&sort=total', 'given more than once'],
  ])('leaves out the whole sort of %s', (query, detail) => {
    expect(queryStringToCriteria(query, options)).toEqual({
      criteria: new Criteria(),
      issues: [{ parameter: 'sort', detail }],
    });
  });

  it.each([
    ['page=0&pageSize=20', { page: 1, pageSize: 20 }, 'page', '"0" is not a positive integer'],
    ['page=3&pageSize=x', { page: 3, pageSize: 25 }, 'pageSize', '"x" is not a positive integer'],
    ['page=3&pageSize=500', { page: 3, pageSize: 25 }, 'pageSize', 'must be at most 100'],
  ])('reads %s as if the wrong parameter were not given', (query, pagination, parameter, detail) => {
    expect(queryStringToCriteria(query, { ...options, defaultPageSize: 25, maxPageSize: 100 })).toEqual({
      criteria: new Criteria({ pagination }),
      issues: [{ parameter, detail }],
    });
  });

  it.each([
    ['page=3', 'required with page'],
    ['page=3&pageSize=x', '"x" is not a positive integer'],
    ['page=3&pageSize=500', 'must be at most 100'],
  ])('has no pagination for %s without a default page size', (query, detail) => {
    expect(queryStringToCriteria(query, { ...options, maxPageSize: 100 })).toEqual({
      criteria: new Criteria(),
      issues: [{ parameter: 'pageSize', detail }],
    });
  });

  it('never returns a page size above the limit, also when the page is wrong', () => {
    const { criteria } = queryStringToCriteria('page=0&pageSize=500', { ...options, defaultPageSize: 25, maxPageSize: 100 });

    expect(criteria.pagination).toEqual({ page: 1, pageSize: 25 });
  });
});
