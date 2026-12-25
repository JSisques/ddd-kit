import { describe, expect, expectTypeOf, it } from 'vitest';

import { FilterFieldRegistry } from '../../domain/querying/filter-field-registry/filter-field-registry.js';
import { FILTER_OPERATOR } from '../../domain/querying/filter/filter-operator.constants.js';
import { InvalidRequestException } from '../../application/exceptions/invalid-request.exception.js';
import { toCriteria as build, type ICriteriaInput } from './criteria-input.js';
import type { IParseCriteriaOptions } from './parse-criteria.js';

const allowed = ['status', 'age', 'tag', 'createdAt', 'name', 'total', 'paid', 'note'];
const fields = new FilterFieldRegistry(Object.fromEntries(allowed.map((field) => [field, FILTER_OPERATOR])));

const limits = { defaultPageSize: 20, maxPageSize: 100 };

/** `toCriteria` with every field above allowed and `limits`, for the tests that are not about those options. */
const toCriteria = (input: ICriteriaInput, options: Partial<IParseCriteriaOptions> = {}) =>
  build(input, { fields, ...limits, ...options });

describe('toCriteria', () => {
  it('does not compile without both page size limits', () => {
    type Options = Parameters<typeof build>[1];

    expectTypeOf<{ fields: FilterFieldRegistry; defaultPageSize: number; maxPageSize: number }>().toExtend<Options>();
    expectTypeOf<{ fields: FilterFieldRegistry; maxPageSize: number }>().not.toExtend<Options>();
    expectTypeOf<{ fields: FilterFieldRegistry; defaultPageSize: number }>().not.toExtend<Options>();
  });

  it('builds the first page with no filters or sorts from empty arguments', () => {
    const criteria = toCriteria({});
    expect(criteria.filters).toEqual([]);
    expect(criteria.sorts).toEqual([]);
    expect(criteria.pagination).toEqual({ page: 1, pageSize: 20 });
  });

  it('maps filters to the kit IFilter values', () => {
    const criteria = toCriteria({
      filters: [
        { field: 'status', operator: 'eq', value: 'active' },
        { field: 'age', operator: 'gte', value: 18 },
        { field: 'tag', operator: 'in', value: ['a', 'b'] },
      ],
    });
    expect(criteria.filters).toEqual([
      { field: 'status', operator: 'eq', value: 'active' },
      { field: 'age', operator: 'gte', value: 18 },
      { field: 'tag', operator: 'in', value: ['a', 'b'] },
    ]);
    expect(criteria.sorts).toEqual([]);
    expect(criteria.pagination).toEqual({ page: 1, pageSize: 20 });
  });

  it('maps sorts to the kit ISort values', () => {
    const criteria = toCriteria({
      sorts: [
        { field: 'createdAt', direction: 'desc' },
        { field: 'name', direction: 'asc' },
      ],
    });
    expect(criteria.sorts).toEqual([
      { field: 'createdAt', direction: 'desc' },
      { field: 'name', direction: 'asc' },
    ]);
  });

  it('maps pagination onto the Criteria', () => {
    expect(toCriteria({ pagination: { page: 2, pageSize: 5 } }).pagination).toEqual({ page: 2, pageSize: 5 });
  });

  it('rejects an unknown filter operator', () => {
    let caught: unknown;
    try {
      toCriteria({
        filters: [
          { field: 'status', operator: 'eq', value: 'active' },
          { field: 'age', operator: 'like', value: 18 },
        ],
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(InvalidRequestException);
    const exception = caught as InvalidRequestException;
    expect(exception.message).toBe('The request is not valid: 1 problem');
    expect(exception.issues).toEqual([
      { parameter: 'filters[1].operator', detail: 'unknown operator "like"', code: 'UNKNOWN_OPERATOR' },
    ]);
  });

  it('rejects in without a list of values', () => {
    let caught: unknown;
    try {
      toCriteria({ filters: [{ field: 'tag', operator: 'in', value: 'a' }] });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(InvalidRequestException);
    expect((caught as InvalidRequestException).issues).toEqual([
      { parameter: 'filters[0].value', detail: 'in needs a list of values', code: 'LIST_REQUIRED' },
    ]);
  });

  it('rejects a list of values outside in', () => {
    let caught: unknown;
    try {
      toCriteria({ filters: [{ field: 'status', operator: 'eq', value: ['active'] }] });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(InvalidRequestException);
    expect((caught as InvalidRequestException).issues).toEqual([
      { parameter: 'filters[0].value', detail: 'only in takes a list of values', code: 'LIST_NOT_ALLOWED' },
    ]);
  });

  it('rejects an unknown sort direction', () => {
    let caught: unknown;
    try {
      toCriteria({ sorts: [{ field: 'name', direction: 'sideways' }] });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(InvalidRequestException);
    expect((caught as InvalidRequestException).issues).toEqual([
      { parameter: 'sorts[0].direction', detail: 'unknown direction "sideways"', code: 'UNKNOWN_SORT_DIRECTION' },
    ]);
  });

  it('prefixes pagination issues with the argument they came from', () => {
    let caught: unknown;
    try {
      toCriteria({ pagination: { pageSize: 0 } });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(InvalidRequestException);
    expect((caught as InvalidRequestException).issues).toEqual([
      { parameter: 'pagination.pageSize', detail: '"0" is not a positive integer', code: 'NOT_A_POSITIVE_INTEGER' },
    ]);
  });

  it('collects every wrong argument in one exception', () => {
    let caught: unknown;
    try {
      toCriteria({
        filters: [{ field: 'status', operator: 'like', value: 'active' }],
        sorts: [{ field: 'name', direction: 'up' }],
        pagination: { page: 0, pageSize: 2 },
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(InvalidRequestException);
    const exception = caught as InvalidRequestException;
    expect(exception.message).toBe('The request is not valid: 3 problems');
    expect(exception.issues).toEqual([
      { parameter: 'filters[0].operator', detail: 'unknown operator "like"', code: 'UNKNOWN_OPERATOR' },
      { parameter: 'sorts[0].direction', detail: 'unknown direction "up"', code: 'UNKNOWN_SORT_DIRECTION' },
      { parameter: 'pagination.page', detail: '"0" is not a positive integer', code: 'NOT_A_POSITIVE_INTEGER' },
    ]);
  });

  it('treats null arguments as not given', () => {
    const criteria = toCriteria({ filters: null, sorts: null, pagination: null });
    expect(criteria.filters).toEqual([]);
    expect(criteria.sorts).toEqual([]);
    expect(criteria.pagination).toEqual({ page: 1, pageSize: 20 });
  });

  it('maps null pagination fields through the toPagination rules', () => {
    expect(toCriteria({ pagination: { page: null, pageSize: 10 } }).pagination).toEqual({ page: 1, pageSize: 10 });
  });

  it('applies the default page size, also without a pagination argument', () => {
    expect(toCriteria({}, { defaultPageSize: 25 }).pagination).toEqual({ page: 1, pageSize: 25 });
    expect(toCriteria({ pagination: { page: 3 } }, { defaultPageSize: 25 }).pagination).toEqual({ page: 3, pageSize: 25 });
  });

  it('caps the page size', () => {
    let caught: unknown;
    try {
      toCriteria({ pagination: { pageSize: 2147483647 } }, { maxPageSize: 100 });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(InvalidRequestException);
    expect((caught as InvalidRequestException).issues).toEqual([
      { parameter: 'pagination.pageSize', detail: 'must be at most 100', code: 'PAGE_SIZE_ABOVE_LIMIT' },
    ]);
  });

  it('rejects the fields and operators the registry does not allow, in one exception', () => {
    let caught: unknown;
    try {
      build(
        {
          filters: [
            { field: 'status', operator: 'eq', value: 'active' },
            { field: 'passwordHash', operator: 'eq', value: 'x' },
            { field: 'status', operator: 'contains', value: 'act' },
          ],
          sorts: [
            { field: 'status', direction: 'asc' },
            { field: 'passwordHash', direction: 'desc' },
          ],
          pagination: { page: 0, pageSize: 2 },
        },
        { ...limits, fields: new FilterFieldRegistry({ status: ['eq'] }) },
      );
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(InvalidRequestException);
    expect((caught as InvalidRequestException).issues).toEqual([
      { parameter: 'filters[1].field', detail: 'Invalid filter field: unknown field "passwordHash"', code: 'UNKNOWN_FIELD' },
      {
        parameter: 'filters[2].operator',
        detail: 'Invalid filter field: operator "contains" is not allowed on "status"',
        code: 'OPERATOR_NOT_ALLOWED',
      },
      { parameter: 'sorts[1].field', detail: 'Invalid filter field: unknown field "passwordHash"', code: 'UNKNOWN_FIELD' },
      { parameter: 'pagination.page', detail: '"0" is not a positive integer', code: 'NOT_A_POSITIVE_INTEGER' },
    ]);
  });

  describe('fieldTypes', () => {
    const fieldTypes = { createdAt: 'date', total: 'number', paid: 'boolean', name: 'string' } as const;
    const issuesOf = (filter: unknown): unknown => {
      let caught: unknown;
      try {
        toCriteria({ filters: [filter] } as ICriteriaInput, { fieldTypes });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(InvalidRequestException);
      return (caught as InvalidRequestException).issues;
    };

    it('converts the text of a typed field, so a date sent as a string is compared as a date', () => {
      const criteria = toCriteria(
        { filters: [{ field: 'createdAt', operator: 'gte', value: '2026-01-01' }] },
        { fieldTypes },
      );

      expect(criteria.filters).toEqual([{ field: 'createdAt', operator: 'gte', value: new Date('2026-01-01') }]);
    });

    it('converts numbers, booleans and every item of an in list', () => {
      const filters = [
        { field: 'total', operator: 'eq', value: '10.5' },
        { field: 'paid', operator: 'eq', value: 'true' },
        { field: 'total', operator: 'in', value: ['1', 2] },
      ];

      expect(toCriteria({ filters }, { fieldTypes }).filters.map(({ value }) => value)).toEqual([10.5, true, [1, 2]]);
    });

    it('leaves other fields, null and values that are not text as they are', () => {
      const filters = [
        { field: 'note', operator: 'eq', value: '2026-01-01' },
        { field: 'name', operator: 'eq', value: '10' },
        { field: 'createdAt', operator: 'eq', value: null },
        { field: 'createdAt', operator: 'lt', value: new Date(0) },
      ];

      expect(toCriteria({ filters }, { fieldTypes }).filters).toEqual(filters);
    });

    it.each([
      [{ field: 'createdAt', operator: 'gte', value: 'soon' }, '"soon" is not a date', 'NOT_A_DATE'],
      [
        { field: 'createdAt', operator: 'gte', value: '0000-01-01' },
        '"0000-01-01" is not between the years 0001 and 9999',
        'NOT_A_DATE',
      ],
      [{ field: 'name', operator: 'eq', value: 'a\0b' }, 'must not have a NUL character', 'NUL_NOT_ALLOWED'],
      [{ field: 'note', operator: 'in', value: ['a', '\0'] }, 'must not have a NUL character', 'NUL_NOT_ALLOWED'],
      [{ field: 'total', operator: 'in', value: ['1', 'x'] }, '"x" is not a number', 'NOT_A_NUMBER'],
      [{ field: 'paid', operator: 'eq', value: 'yes' }, '"yes" is not true or false', 'NOT_A_BOOLEAN'],
      [{ field: 'createdAt', operator: 'in', value: ['2026-01-01'] }, 'in only accepts string or number fields', 'IN_NOT_ALLOWED'],
    ])('rejects %j', (filter, detail, code) => {
      expect(issuesOf(filter)).toEqual([{ parameter: 'filters[0].value', detail, code }]);
    });
  });

  describe('input the types exclude but the wire can carry', () => {
    const issuesOf = (input: unknown): unknown => {
      let caught: unknown;
      try {
        toCriteria(input as ICriteriaInput);
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(InvalidRequestException);
      return (caught as InvalidRequestException).issues;
    };

    it.each(['neq', 'in'])('rejects a %s filter without a value', (operator) => {
      expect(issuesOf({ filters: [{ field: 'status', operator }] })).toEqual([
        { parameter: 'filters[0].value', detail: 'required', code: 'VALUE_REQUIRED' },
      ]);
    });

    it('rejects an object as a value', () => {
      expect(issuesOf({ filters: [{ field: 'status', operator: 'eq', value: { $ne: null } }] })).toEqual([
        { parameter: 'filters[0].value', detail: 'must be a string, number, boolean, date or null', code: 'INVALID_VALUE' },
      ]);
    });

    it.each([
      { operator: 'gte', value: new Date(Number.NaN), detail: 'not a valid date', code: 'NOT_A_DATE' },
      {
        operator: 'gte',
        value: new Date('0000-12-31T23:59:59.999Z'),
        detail: 'not between the years 0001 and 9999',
        code: 'NOT_A_DATE',
      },
      {
        operator: 'gte',
        value: new Date('+010000-01-01T00:00:00.000Z'),
        detail: 'not between the years 0001 and 9999',
        code: 'NOT_A_DATE',
      },
      { operator: 'gte', value: Number.NaN, detail: 'not a finite number', code: 'NOT_A_NUMBER' },
      { operator: 'gte', value: Number.POSITIVE_INFINITY, detail: 'not a finite number', code: 'NOT_A_NUMBER' },
      { operator: 'in', value: [1, Number.NaN], detail: 'not a finite number', code: 'NOT_A_NUMBER' },
    ])('rejects $value with $operator', ({ operator, value, detail, code }) => {
      expect(issuesOf({ filters: [{ field: 'total', operator, value }] })).toEqual([
        { parameter: 'filters[0].value', detail, code },
      ]);
    });

    it.each([{ value: [null, 'a'] }, { value: ['a', { $ne: null }] }, { value: [true] }, { value: [['a']] }])(
      'rejects in with $value',
      ({ value }) => {
        expect(issuesOf({ filters: [{ field: 'tag', operator: 'in', value }] })).toEqual([
          { parameter: 'filters[0].value', detail: 'in only takes strings and numbers', code: 'INVALID_LIST_ITEM' },
        ]);
      },
    );

    it('rejects null items in the lists, along with the other wrong arguments', () => {
      expect(issuesOf({ filters: [null, { field: 'age', operator: 'like', value: 18 }], sorts: [null] })).toEqual([
        { parameter: 'filters[0]', detail: 'must not be null', code: 'MUST_NOT_BE_NULL' },
        { parameter: 'filters[1].operator', detail: 'unknown operator "like"', code: 'UNKNOWN_OPERATOR' },
        { parameter: 'sorts[0]', detail: 'must not be null', code: 'MUST_NOT_BE_NULL' },
      ]);
    });

    it.each([
      null,
      '',
      0,
      false,
      new Date(0),
      new Date('0001-01-01T00:00:00.000Z'),
      new Date('9999-12-31T23:59:59.999Z'),
    ])('keeps the valid value %j', (value) => {
      const filter = { field: 'status', operator: 'neq', value };
      expect(toCriteria({ filters: [filter] }).filters).toEqual([filter]);
    });

    it('keeps an empty list and a list of strings and numbers with in', () => {
      const filters = [
        { field: 'tag', operator: 'in', value: [] },
        { field: 'tag', operator: 'in', value: ['a', 1] },
      ];
      expect(toCriteria({ filters }).filters).toEqual(filters);
    });
  });

  describe('fields declared by their type', () => {
    const typed = new FilterFieldRegistry({ updatedAt: 'date', total: 'number', paid: 'boolean', count: ['eq'] });

    it('converts by the type of the registry, and by fieldTypes the fields declared only with operators', () => {
      const filters = [
        { field: 'updatedAt', operator: 'gt', value: '2026-01-02' },
        { field: 'total', operator: 'gt', value: '9' },
        { field: 'paid', operator: 'eq', value: 'true' },
        { field: 'count', operator: 'eq', value: '3' },
      ];

      const criteria = build({ filters }, { ...limits, fields: typed, fieldTypes: { total: 'string', count: 'number' } });

      expect(criteria.filters.map(({ value }) => value)).toEqual([new Date('2026-01-02'), 9, true, 3]);
    });

    it.each([
      ['updatedAt', 'yesterday', 'NOT_A_DATE'],
      ['total', 'x', 'NOT_A_NUMBER'],
      ['paid', 'yes', 'NOT_A_BOOLEAN'],
    ])('rejects %s with the text %s', (field, value, code) => {
      let caught: unknown;
      try {
        build({ filters: [{ field, operator: 'eq', value }] }, { ...limits, fields: typed });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(InvalidRequestException);
      expect((caught as InvalidRequestException).issues).toEqual([
        expect.objectContaining({ parameter: 'filters[0].value', code }),
      ]);
    });
  });
});
