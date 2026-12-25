import { describe, expect, expectTypeOf, it } from 'vitest';

import { FilterFieldRegistry } from '../../domain/querying/filter-field-registry/filter-field-registry.js';
import { InvalidRequestException } from '../../application/exceptions/invalid-request.exception.js';
import { parseCriteria, type IParseCriteriaOptions } from './parse-criteria.js';

const fields = new FilterFieldRegistry({
  name: ['eq', 'contains'],
  status: ['eq', 'in'],
  total: ['gte', 'lte', 'in'],
  paid: ['eq'],
  createdAt: ['lt', 'gte'],
});

const limits = { defaultPageSize: 20, maxPageSize: 100 };

const options: IParseCriteriaOptions = {
  ...limits,
  fields,
  fieldTypes: { total: 'number', paid: 'boolean', createdAt: 'date' },
};

function issuesOf(query: string, overrides: Partial<IParseCriteriaOptions> = {}) {
  try {
    parseCriteria(query, { ...options, ...overrides });
  } catch (error) {
    expect(error).toBeInstanceOf(InvalidRequestException);
    return (error as InvalidRequestException).issues;
  }
  throw new Error('expected parseCriteria to throw');
}

describe('parseCriteria', () => {
  it('does not compile without both page size limits', () => {
    type Options = Parameters<typeof parseCriteria>[1];

    expectTypeOf<{ fields: FilterFieldRegistry; defaultPageSize: number; maxPageSize: number }>().toExtend<Options>();
    expectTypeOf<{ fields: FilterFieldRegistry; maxPageSize: number }>().not.toExtend<Options>();
    expectTypeOf<{ fields: FilterFieldRegistry; defaultPageSize: number }>().not.toExtend<Options>();
  });

  it('returns the first page with no filters or sorts for an empty query', () => {
    const criteria = parseCriteria('', options);

    expect(criteria.filters).toEqual([]);
    expect(criteria.sorts).toEqual([]);
    expect(criteria.pagination).toEqual({ page: 1, pageSize: 20 });
  });

  it('reads filters, sorts and pagination, with or without a leading ?', () => {
    for (const query of [
      '?filter[name][contains]=ana&sort=-createdAt,name&page=2&pageSize=20',
      'filter%5Bname%5D%5Bcontains%5D=ana&sort=-createdAt%2Cname&page=2&pageSize=20',
    ]) {
      const criteria = parseCriteria(query, options);

      expect(criteria.filters).toEqual([{ field: 'name', operator: 'contains', value: 'ana' }]);
      expect(criteria.sorts).toEqual([
        { field: 'createdAt', direction: 'desc' },
        { field: 'name', direction: 'asc' },
      ]);
      expect(criteria.pagination).toEqual({ page: 2, pageSize: 20 });
    }
  });

  it('accepts URLSearchParams and ignores parameters that are not part of a criteria', () => {
    const criteria = parseCriteria(new URLSearchParams('filter[status][eq]=open&expand=lines'), options);

    expect(criteria.filters).toEqual([{ field: 'status', operator: 'eq', value: 'open' }]);
  });

  it('collects the repeated values of an in filter, converted to the field type', () => {
    expect(parseCriteria('filter[status][in]=open&filter[status][in]=paid', options).filters).toEqual([
      { field: 'status', operator: 'in', value: ['open', 'paid'] },
    ]);
    expect(parseCriteria('filter[total][in]=1&filter[total][in]=2.5', options).filters).toEqual([
      { field: 'total', operator: 'in', value: [1, 2.5] },
    ]);
  });

  it('converts numbers, booleans and dates', () => {
    const criteria = parseCriteria(
      'filter[total][gte]=10.5&filter[paid][eq]=false&filter[createdAt][lt]=2026-01-02T03:04:05.000Z',
      options,
    );

    expect(criteria.filters).toEqual([
      { field: 'total', operator: 'gte', value: 10.5 },
      { field: 'paid', operator: 'eq', value: false },
      { field: 'createdAt', operator: 'lt', value: new Date('2026-01-02T03:04:05.000Z') },
    ]);
  });

  it('applies the default page size, and page 1 when only the size is given', () => {
    expect(parseCriteria('', { ...options, defaultPageSize: 25 }).pagination).toEqual({ page: 1, pageSize: 25 });
    expect(parseCriteria('page=3', { ...options, defaultPageSize: 25 }).pagination).toEqual({ page: 3, pageSize: 25 });
    expect(parseCriteria('pageSize=5', options).pagination).toEqual({ page: 1, pageSize: 5 });
  });

  it('rejects unknown fields and disallowed operators through the FilterFieldRegistry', () => {
    expect(issuesOf('filter[colour][eq]=red&filter[name][gte]=a&sort=colour')).toEqual([
      { parameter: 'filter[colour][eq]', detail: 'Invalid filter field: unknown field "colour"', code: 'UNKNOWN_FIELD' },
      { parameter: 'filter[name][gte]', detail: 'Invalid filter field: operator "gte" is not allowed on "name"', code: 'OPERATOR_NOT_ALLOWED' },
      { parameter: 'sort', detail: 'Invalid filter field: unknown field "colour"', code: 'UNKNOWN_FIELD' },
    ]);
  });

  it('rejects malformed filters and unknown operators', () => {
    expect(issuesOf('filter[name]=ana&filter[name][like]=ana')).toEqual([
      { parameter: 'filter[name]', detail: 'expected filter[<field>][<operator>]', code: 'MALFORMED_FILTER' },
      { parameter: 'filter[name][like]', detail: 'unknown operator "like"', code: 'UNKNOWN_OPERATOR' },
    ]);
  });

  it('rejects values that do not match the field type', () => {
    expect(issuesOf('filter[total][gte]=ten&filter[paid][eq]=yes&filter[createdAt][lt]=soon&filter[total][lte]=')).toEqual([
      { parameter: 'filter[total][gte]', detail: '"ten" is not a number', code: 'NOT_A_NUMBER' },
      { parameter: 'filter[paid][eq]', detail: '"yes" is not true or false', code: 'NOT_A_BOOLEAN' },
      { parameter: 'filter[createdAt][lt]', detail: '"soon" is not a date', code: 'NOT_A_DATE' },
      { parameter: 'filter[total][lte]', detail: '"" is not a number', code: 'NOT_A_NUMBER' },
    ]);
  });

  it('rejects a repeated filter that is not in, and an in filter on a boolean or date field', () => {
    const fieldsWithIn = new FilterFieldRegistry({ name: ['eq'], paid: ['in'] });

    expect(issuesOf('filter[name][eq]=a&filter[name][eq]=b&filter[paid][in]=true', { fields: fieldsWithIn })).toEqual([
      { parameter: 'filter[name][eq]', detail: 'given more than once', code: 'REPEATED_PARAMETER' },
      { parameter: 'filter[paid][in]', detail: 'in only accepts string or number fields', code: 'IN_NOT_ALLOWED' },
    ]);
  });

  it('rejects malformed sorts and pagination', () => {
    expect(issuesOf('sort=name,,-&sort=name&page=0&pageSize=x')).toEqual([
      { parameter: 'sort', detail: 'given more than once', code: 'REPEATED_PARAMETER' },
      { parameter: 'page', detail: '"0" is not a positive integer', code: 'NOT_A_POSITIVE_INTEGER' },
      { parameter: 'pageSize', detail: '"x" is not a positive integer', code: 'NOT_A_POSITIVE_INTEGER' },
    ]);
    expect(issuesOf('sort=name,,-')).toEqual([{ parameter: 'sort', detail: 'empty field in "name,,-"', code: 'EMPTY_SORT_FIELD' }]);
  });

  it('caps the page size', () => {
    expect(issuesOf('pageSize=500', { maxPageSize: 100 })).toEqual([
      { parameter: 'pageSize', detail: 'must be at most 100', code: 'PAGE_SIZE_ABOVE_LIMIT' },
    ]);
  });

  it('accepts any safe page size when the maximum is Infinity', () => {
    const unlimited = { ...options, maxPageSize: Infinity };

    expect(parseCriteria('pageSize=9007199254740991', unlimited).pagination).toEqual({ page: 1, pageSize: Number.MAX_SAFE_INTEGER });
    expect(issuesOf('pageSize=9007199254740992', unlimited)).toEqual([
      { parameter: 'pageSize', detail: 'too large', code: 'NUMBER_TOO_LARGE' },
    ]);
  });

  it.each([
    ['a digit string that overflows to Infinity', '9'.repeat(309)],
    ['the first unsafe integer', '9007199254740992'],
  ])('rejects %s as page or pageSize', (_case, huge) => {
    expect(issuesOf(`pageSize=${huge}`, limits)).toEqual([{ parameter: 'pageSize', detail: 'too large', code: 'NUMBER_TOO_LARGE' }]);
    expect(issuesOf(`page=${huge}&pageSize=10`, limits)).toEqual([{ parameter: 'page', detail: 'too large', code: 'NUMBER_TOO_LARGE' }]);
  });

  it('accepts the largest safe integer as page', () => {
    expect(parseCriteria('page=9007199254740991&pageSize=10', options).pagination).toEqual({
      page: Number.MAX_SAFE_INTEGER,
      pageSize: 10,
    });
  });

  describe('date filters', () => {
    const options = { ...limits, fields: new FilterFieldRegistry({ at: ['eq'] }), fieldTypes: { at: 'date' as const } };
    const parse = (text: string) => parseCriteria(`filter[at][eq]=${encodeURIComponent(text)}`, options);

    it.each([
      ['2026-02-28', '2026-02-28T00:00:00.000Z'],
      ['2024-02-29', '2024-02-29T00:00:00.000Z'],
      ['2000-02-29T12:30Z', '2000-02-29T12:30:00.000Z'],
      ['2026-01-02T03:04:05Z', '2026-01-02T03:04:05.000Z'],
      ['2026-01-02T03:04:05.123456Z', '2026-01-02T03:04:05.123Z'],
      ['2026-01-02T00:30:00+02:00', '2026-01-01T22:30:00.000Z'],
      ['2026-01-02T23:00-05:30', '2026-01-03T04:30:00.000Z'],
      ['0001-01-01', '0001-01-01T00:00:00.000Z'],
      ['9999-12-31', '9999-12-31T00:00:00.000Z'],
      ['9999-12-31T23:59:59.999Z', '9999-12-31T23:59:59.999Z'],
    ])('reads %s', (text, iso) => {
      expect(parse(text).filters[0]?.value).toEqual(new Date(iso));
    });

    it.each([
      '1',
      'foo 1',
      '01/02/2026',
      '2026',
      '2026-1-2',
      '2026-02-31',
      '2026-02-29',
      '1900-02-29',
      '2026-04-31',
      '2026-13-01',
      '2026-01-00',
      '2026-01-02T03:04:05',
      '2026-01-02 03:04:05Z',
      '2026-01-02T24:00:00Z',
      '2026-01-02T03:60:00Z',
      '2026-01-02T03:04:05+0200',
      '2026-01-02T03:04:05+24:00',
      '2026-01-02Z',
      ' 2026-01-02',
      '+999999-01-01T00:00:00Z',
      '',
    ])('rejects "%s"', (text) => {
      expect(() => parse(text)).toThrow(InvalidRequestException);
    });

    it.each([
      '0000-01-01',
      '0000-12-31T23:59:59.999Z',
      '-000001-01-01',
      '+010000-01-01',
      '+275760-01-01',
      // The offset takes them out of the range in UTC, which is what the `Date` holds.
      '0001-01-01T00:00+01:00',
      '9999-12-31T23:59-01:00',
    ])('rejects %s, outside the years 0001 to 9999', (text) => {
      expect(issuesOf(`filter[at][eq]=${encodeURIComponent(text)}`, options)).toEqual([
        { parameter: 'filter[at][eq]', detail: `"${text}" is not between the years 0001 and 9999`, code: 'NOT_A_DATE' },
      ]);
    });
  });

  describe('string filters', () => {
    it.each([
      ['filter[name][eq]=%00', 'filter[name][eq]'],
      ['filter[name][contains]=a%00b', 'filter[name][contains]'],
      ['filter[status][in]=open&filter[status][in]=a%00', 'filter[status][in]'],
    ])('rejects the NUL character of %s', (query, parameter) => {
      expect(issuesOf(query)).toEqual([
        { parameter, detail: 'must not have a NUL character', code: 'NUL_NOT_ALLOWED' },
      ]);
    });

    it.each(['', '\u0001\n\t', '\\0', '%00', 'ñ 😀'])('keeps the text %j', (text) => {
      expect(parseCriteria(`filter[name][eq]=${encodeURIComponent(text)}`, options).filters[0]?.value).toBe(text);
    });
  });

  describe('number filters', () => {
    const options = { ...limits, fields: new FilterFieldRegistry({ n: ['eq'] }), fieldTypes: { n: 'number' as const } };
    const parse = (text: string) => parseCriteria(`filter[n][eq]=${encodeURIComponent(text)}`, options);

    it.each([0, 12, -3, 10.5, -0.25, 1e21, -1e-7, 1.5e300, Number.MAX_VALUE, Number.MIN_VALUE])(
      'reads back String(%s)',
      (value) => {
        expect(parse(String(value)).filters[0]?.value).toBe(value);
      },
    );

    it.each(['0x10', '0o7', '0b1', ' 5', '5 ', '+5', 'Infinity', '-Infinity', 'NaN', '.5', '5.', '1e', '1e999', '-', ''])(
      'rejects "%s"',
      (text) => {
        expect(() => parse(text)).toThrow(InvalidRequestException);
      },
    );
  });

  describe('fields declared by their type', () => {
    const typed = new FilterFieldRegistry({ updatedAt: 'date', total: 'number', paid: 'boolean', count: ['eq'] });

    it('converts by the type of the registry, and by fieldTypes the fields declared only with operators', () => {
      const query = 'filter[updatedAt][gt]=2026-01-02&filter[total][gt]=9&filter[paid][eq]=true&filter[count][eq]=3';

      const { filters } = parseCriteria(query, { ...limits, fields: typed, fieldTypes: { total: 'string', count: 'number' } });

      expect(filters.map(({ value }) => value)).toEqual([new Date('2026-01-02'), 9, true, 3]);
    });

    it.each([
      ['filter[updatedAt][gt]', 'yesterday', 'NOT_A_DATE'],
      ['filter[total][gt]', 'x', 'NOT_A_NUMBER'],
      ['filter[paid][eq]', 'yes', 'NOT_A_BOOLEAN'],
    ])('rejects %s=%s', (parameter, text, code) => {
      expect(issuesOf(`${parameter}=${text}`, { fields: typed, fieldTypes: {} })).toEqual([
        expect.objectContaining({ parameter, code }),
      ]);
    });
  });
});
