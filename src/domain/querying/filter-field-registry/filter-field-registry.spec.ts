import { describe, expect, expectTypeOf, it } from 'vitest';

import { Criteria } from '../criteria/criteria.js';
import { FILTER_OPERATOR, type FilterOperator } from '../filter/filter-operator.constants.js';
import type { IFilter } from '../filter/filter.js';
import { FilterFieldRegistry, type FilterFieldDefinition } from './filter-field-registry.js';
import { InvalidFilterFieldException } from './invalid-filter-field.exception.js';

const registry = new FilterFieldRegistry({ price: ['gte', 'lte'], city: ['eq', 'in'] });

describe('FilterFieldRegistry', () => {
  it('accepts allowed fields and operators', () => {
    const criteria = new Criteria()
      .addFilter({ field: 'price', operator: 'lte', value: 1 })
      .addSort({ field: 'city', direction: 'asc' });
    expect(() => registry.assertAllowed(criteria)).not.toThrow();
    expect(registry.has('price')).toBe(true);
  });

  it('rejects an unknown field', () => {
    const criteria = new Criteria().addFilter({ field: 'secret', operator: 'eq', value: 1 });
    expect(() => registry.assertAllowed(criteria)).toThrow(InvalidFilterFieldException);
  });

  it('rejects a disallowed operator', () => {
    const criteria = new Criteria().addFilter({ field: 'city', operator: 'gt', value: 1 });
    expect(() => registry.assertAllowed(criteria)).toThrow(InvalidFilterFieldException);
  });

  it('rejects sorting on an unknown field', () => {
    const criteria = new Criteria().addSort({ field: 'secret', direction: 'desc' });
    expect(() => registry.assertAllowed(criteria)).toThrow(InvalidFilterFieldException);
  });

  it('keeps its whitelist when the operators it was built from change', () => {
    const operators: FilterOperator[] = ['eq'];
    const statusRegistry = new FilterFieldRegistry({ status: operators });

    operators.push('contains');

    const criteria = new Criteria().addFilter({ field: 'status', operator: 'contains', value: 'a' });
    expect(() => statusRegistry.assertAllowed(criteria)).toThrow(InvalidFilterFieldException);
  });

  describe('fields declared by their type', () => {
    const allowedOperators = (fields: FilterFieldRegistry, field: string) =>
      FILTER_OPERATOR.filter((operator) => {
        try {
          fields.assertAllowed(new Criteria({ filters: [{ field, operator, value: operator === 'in' ? [] : 1 } as IFilter] }));
          return true;
        } catch {
          return false;
        }
      });

    const mixed = new FilterFieldRegistry({
      title: 'string',
      total: 'number',
      paid: 'boolean',
      createdAt: 'date',
      authorId: { type: 'string', operators: ['eq', 'in'] },
      rank: { type: 'string', operators: ['gt'] },
      status: ['eq', 'contains'],
    });

    it.each([
      ['title', ['eq', 'neq', 'in', 'contains']],
      ['total', ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'in']],
      ['paid', ['eq', 'neq']],
      ['createdAt', ['eq', 'neq', 'gt', 'gte', 'lt', 'lte']],
      ['authorId', ['eq', 'in']],
      ['rank', ['gt']],
      ['status', ['eq', 'contains']],
    ])('accepts on %s only %j', (field, operators) => {
      expect(allowedOperators(mixed, field)).toEqual(operators);
    });

    it.each([
      ['title', 'string'],
      ['total', 'number'],
      ['paid', 'boolean'],
      ['createdAt', 'date'],
      ['authorId', 'string'],
      ['status', undefined],
      ['secret', undefined],
    ])('knows that the type of %s is %s', (field, type) => {
      expect(mixed.typeOf(field)).toBe(type);
    });

    it('rejects an unknown field in filters and in sorts', () => {
      const filter = new Criteria().addFilter({ field: 'secret', operator: 'eq', value: 1 });
      const sort = new Criteria().addSort({ field: 'secret', direction: 'asc' });

      expect(() => mixed.assertAllowed(filter)).toThrow(InvalidFilterFieldException);
      expect(() => mixed.assertAllowed(sort)).toThrow(InvalidFilterFieldException);
      expect(() => mixed.assertAllowed(new Criteria().addSort({ field: 'title', direction: 'asc' }))).not.toThrow();
    });

    it('keeps its whitelist when the operators of a typed field change', () => {
      const operators: ('eq' | 'contains')[] = ['eq'];
      const fields = new FilterFieldRegistry({ name: { type: 'string', operators } });

      operators.push('contains');

      expect(allowedOperators(fields, 'name')).toEqual(['eq']);
    });

    it('does not compile with an unknown type or an operator the type cannot use', () => {
      expectTypeOf<'date'>().toExtend<FilterFieldDefinition>();
      expectTypeOf<'dat'>().not.toExtend<FilterFieldDefinition>();
      expectTypeOf<{ type: 'string'; operators: ['gt', 'contains'] }>().toExtend<FilterFieldDefinition>();
      expectTypeOf<{ type: 'number'; operators: ['gte', 'in'] }>().toExtend<FilterFieldDefinition>();
      expectTypeOf<{ type: 'date'; operators: ['in'] }>().not.toExtend<FilterFieldDefinition>();
      expectTypeOf<{ type: 'number'; operators: ['contains'] }>().not.toExtend<FilterFieldDefinition>();
      expectTypeOf<{ type: 'boolean'; operators: ['gt'] }>().not.toExtend<FilterFieldDefinition>();
    });
  });
});
