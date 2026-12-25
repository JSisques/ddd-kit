import { describe, expect, it } from 'vitest';

import { Criteria, FilterFieldRegistry } from '../../src/domain/index.js';
import { criteriaToQueryString, queryStringToCriteria } from '../../src/presentation/index.js';
import { toCriteria } from '../../src/transport/graphql/index.js';
import { InvalidRequestException, parseCriteria, type IParseCriteriaOptions } from '../../src/transport/index.js';

// presentation writes the query string, and both presentation and transport read it; they cannot import
// each other, so this contract test keeps both sides of ADR-0008 in step.
const limits = { defaultPageSize: 20, maxPageSize: 100 };

describe('Criteria query string contract', () => {
  it('reads back exactly what presentation writes, on the server and on the frontend', () => {
    const criteria = new Criteria()
      .addFilter({ field: 'name', operator: 'contains', value: 'a&b = c,d' })
      .addFilter({ field: 'status', operator: 'in', value: ['open', 'paid'] })
      .addFilter({ field: 'total', operator: 'gte', value: 10.5 })
      .addFilter({ field: 'total', operator: 'in', value: [1, 2] })
      .addFilter({ field: 'paid', operator: 'eq', value: true })
      .addFilter({ field: 'createdAt', operator: 'lt', value: new Date('2026-01-02T03:04:05.000Z') })
      .addSort({ field: 'createdAt', direction: 'desc' })
      .addSort({ field: 'name', direction: 'asc' })
      .paginate({ page: 3, pageSize: 50 });

    const query = criteriaToQueryString(criteria);
    const options: IParseCriteriaOptions = {
      ...limits,
      fields: new FilterFieldRegistry({
        name: ['contains'],
        status: ['in'],
        total: ['gte', 'in'],
        paid: ['eq'],
        createdAt: ['lt'],
      }),
      fieldTypes: { total: 'number', paid: 'boolean', createdAt: 'date' },
    };

    expect(parseCriteria(query, options)).toEqual(criteria);
    expect(queryStringToCriteria(query, options)).toEqual({ criteria, issues: [] });
  });

  const fields = new FilterFieldRegistry({ '': ['eq'], 'a]': ['eq'], 'a,b': ['eq'], '-a': ['eq'], status: ['neq'], n: ['eq'], d: 'date', s: 'string' });
  const parse = (query: string) => parseCriteria(query, { ...limits, fields, fieldTypes: { n: 'number' } });

  it.each([
    [
      'two neq filters on one field',
      new Criteria()
        .addFilter({ field: 'status', operator: 'neq', value: 'a' })
        .addFilter({ field: 'status', operator: 'neq', value: 'b' }),
      'filter[status][neq]=a&filter[status][neq]=b',
    ],
    ['an empty filter field', new Criteria().addFilter({ field: '', operator: 'eq', value: 'x' }), 'filter[][eq]=x'],
    ['a filter field with ]', new Criteria().addFilter({ field: 'a]', operator: 'eq', value: 'x' }), 'filter[a%5D][eq]=x'],
    ['NaN', new Criteria().addFilter({ field: 'n', operator: 'eq', value: Number.NaN }), 'filter[n][eq]=NaN'],
    ['Infinity', new Criteria().addFilter({ field: 'n', operator: 'in', value: [1, Infinity] }), 'filter[n][eq]=Infinity'],
    ['a NUL character', new Criteria().addFilter({ field: 's', operator: 'in', value: ['a', '\0'] }), 'filter[s][in]=%00'],
    [
      'a date before the year 0001',
      new Criteria().addFilter({ field: 'd', operator: 'eq', value: new Date('0000-12-31') }),
      'filter[d][eq]=0000-12-31T00:00:00.000Z',
    ],
    [
      'a date after the year 9999',
      new Criteria().addFilter({ field: 'd', operator: 'eq', value: new Date('+010000-01-01') }),
      'filter[d][eq]=%2B010000-01-01T00:00:00.000Z',
    ],
    ['an empty sort field', new Criteria().addSort({ field: '', direction: 'asc' }), 'sort='],
    ['an empty descending sort field', new Criteria().addSort({ field: '', direction: 'desc' }), 'sort=-'],
  ])('refuses to write %s, which the server always rejects', (_case, criteria, query) => {
    expect(() => criteriaToQueryString(criteria)).toThrow(TypeError);
    expect(() => parse(query)).toThrow(InvalidRequestException);
  });

  it.each([
    [0, 10],
    [1.5, 10],
    [1, -1],
    [1, 2 ** 53],
  ])('has no criteria for page %s with pageSize %s, which the server always rejects', (page, pageSize) => {
    expect(() => new Criteria().paginate({ page, pageSize })).toThrow(RangeError);
    expect(() => parse(`page=${page}&pageSize=${pageSize}`)).toThrow(InvalidRequestException);
  });

  it('refuses to write an invalid date, which has no text form', () => {
    const criteria = new Criteria().addFilter({ field: 'createdAt', operator: 'lt', value: new Date('x') });

    expect(() => criteriaToQueryString(criteria)).toThrow(
      new TypeError('Filter on "createdAt": an invalid date cannot be written in a query string'),
    );
  });

  it.each([
    ['a sort field with a comma', 'a,b', 'sort=a%2Cb', [{ field: 'a', direction: 'asc' }, { field: 'b', direction: 'asc' }]],
    ['an ascending sort field starting with -', '-a', 'sort=-a', [{ field: 'a', direction: 'desc' }]],
  ] as const)('refuses to write %s, which the server reads as another sort', (_case, field, query, read) => {
    const criteria = new Criteria().addSort({ field, direction: 'asc' });

    expect(() => criteriaToQueryString(criteria)).toThrow(TypeError);
    const lenient = new FilterFieldRegistry({ a: ['eq'], b: ['eq'] });
    expect(parseCriteria(query, { ...limits, fields: lenient }).sorts).toEqual(read);
  });

  it('reads back a descending sort field that starts with -', () => {
    const criteria = new Criteria().addSort({ field: '-a', direction: 'desc' }).paginate({ page: 1, pageSize: 20 });

    expect(parse(criteriaToQueryString(criteria))).toEqual(criteria);
  });

  const codesOf = (read: () => unknown) => {
    try {
      read();
    } catch (error) {
      return (error as InvalidRequestException).issues.map(({ code }) => code);
    }
    return [];
  };

  it.each([
    ['filter[n][like]=1', { filters: [{ field: 'n', operator: 'like', value: '1' }] }, 'UNKNOWN_OPERATOR'],
    ['filter[n][eq]=x', { filters: [{ field: 'n', operator: 'eq', value: 'x' }] }, 'NOT_A_NUMBER'],
    ['filter[n][eq]=NaN', { filters: [{ field: 'n', operator: 'eq', value: Number.NaN }] }, 'NOT_A_NUMBER'],
    ['filter[b][eq]=x', { filters: [{ field: 'b', operator: 'eq', value: 'x' }] }, 'NOT_A_BOOLEAN'],
    ['filter[d][eq]=x', { filters: [{ field: 'd', operator: 'eq', value: 'x' }] }, 'NOT_A_DATE'],
    ['filter[d][eq]=0000-01-01', { filters: [{ field: 'd', operator: 'eq', value: '0000-01-01' }] }, 'NOT_A_DATE'],
    ['filter[s][eq]=%00', { filters: [{ field: 's', operator: 'eq', value: '\0' }] }, 'NUL_NOT_ALLOWED'],
    ['filter[d][in]=x', { filters: [{ field: 'd', operator: 'in', value: ['x'] }] }, 'IN_NOT_ALLOWED'],
    ['filter[x][eq]=1', { filters: [{ field: 'x', operator: 'eq', value: '1' }] }, 'UNKNOWN_FIELD'],
    ['filter[n][gt]=1', { filters: [{ field: 'n', operator: 'gt', value: '1' }] }, 'OPERATOR_NOT_ALLOWED'],
    ['sort=x', { sorts: [{ field: 'x', direction: 'asc' }] }, 'UNKNOWN_FIELD'],
    ['page=0&pageSize=1', { pagination: { page: 0, pageSize: 1 } }, 'NOT_A_POSITIVE_INTEGER'],
    ['pageSize=9007199254740992', { pagination: { pageSize: 2 ** 53 } }, 'NUMBER_TOO_LARGE'],
    ['pageSize=101', { pagination: { pageSize: 101 } }, 'PAGE_SIZE_ABOVE_LIMIT'],
  ])('gives %s the code its GraphQL arguments get', (query, input, code) => {
    const options: IParseCriteriaOptions = {
      ...limits,
      fields: new FilterFieldRegistry({ n: ['eq'], b: ['eq'], d: ['eq', 'in'], s: ['eq'] }),
      fieldTypes: { n: 'number', b: 'boolean', d: 'date' },
    };

    expect(codesOf(() => parseCriteria(query, options))).toEqual([code]);
    expect(codesOf(() => toCriteria(input, options))).toEqual([code]);
  });
});
