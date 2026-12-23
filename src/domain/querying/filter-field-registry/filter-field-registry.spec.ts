import { describe, expect, it } from 'vitest';

import { Criteria } from '../criteria/criteria.js';
import type { FilterOperator } from '../filter/filter-operator.constants.js';
import { FilterFieldRegistry } from './filter-field-registry.js';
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
});
