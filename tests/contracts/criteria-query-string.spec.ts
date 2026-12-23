import { describe, expect, it } from 'vitest';

import { Criteria, FilterFieldRegistry } from '../../src/domain/index.js';
import { criteriaToQueryString, queryStringToCriteria } from '../../src/presentation/index.js';
import { InvalidRequestException, parseCriteria, type IParseCriteriaOptions } from '../../src/transport/index.js';

// presentation writes the query string, and both presentation and transport read it; they cannot import
// each other, so this contract test keeps both sides of ADR-0008 in step.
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

  const fields = new FilterFieldRegistry({ '': ['eq'], 'a]': ['eq'], 'a,b': ['eq'], '-a': ['eq'], status: ['neq'], n: ['eq'] });
  const parse = (query: string) => parseCriteria(query, { fields, fieldTypes: { n: 'number' } });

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
    expect(parseCriteria(query, { fields: lenient }).sorts).toEqual(read);
  });

  it('reads back a descending sort field that starts with -', () => {
    const criteria = new Criteria().addSort({ field: '-a', direction: 'desc' });

    expect(parse(criteriaToQueryString(criteria))).toEqual(criteria);
  });
});
