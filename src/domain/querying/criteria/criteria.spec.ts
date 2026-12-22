import { describe, expect, it } from 'vitest';

import { Criteria } from './criteria.js';

describe('Criteria', () => {
  it('returns a new instance when a filter is added and leaves the original unchanged', () => {
    const original = new Criteria();
    const next = original.addFilter({ field: 'price', operator: 'lte', value: 200000 });

    expect(next).not.toBe(original);
    expect(original.filters).toHaveLength(0);
    expect(next.filters).toEqual([{ field: 'price', operator: 'lte', value: 200000 }]);
  });

  it('returns a new instance when a sort is added or pagination is set', () => {
    const original = new Criteria();
    const sorted = original.addSort({ field: 'price', direction: 'asc' });
    const paged = sorted.paginate({ page: 2, pageSize: 20 });

    expect(original.sorts).toHaveLength(0);
    expect(sorted.pagination).toBeNull();
    expect(paged.sorts).toEqual([{ field: 'price', direction: 'asc' }]);
    expect(paged.pagination).toEqual({ page: 2, pageSize: 20 });
  });

  it('cannot be mutated from outside', () => {
    const criteria = new Criteria().addFilter({ field: 'a', operator: 'eq', value: 1 });
    expect(() => (criteria.filters as unknown as unknown[]).push({})).toThrow(TypeError);
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53])(
    'rejects %s as a page or as a page size',
    (value) => {
      expect(() => new Criteria({ pagination: { page: value, pageSize: 2 } })).toThrow(
        new RangeError(`Criteria: page must be a positive integer, got ${value}`),
      );
      expect(() => new Criteria().paginate({ page: 1, pageSize: value })).toThrow(
        new RangeError(`Criteria: pageSize must be a positive integer, got ${value}`),
      );
    },
  );

  it('does not change when the filters, values and sorts it was built from change', () => {
    const list = ['a'];
    const date = new Date(0);
    const inFilter = { field: 'status', operator: 'in' as const, value: list };
    const sort: { field: string; direction: 'asc' | 'desc' } = { field: 'price', direction: 'asc' };
    const criteria = new Criteria({
      filters: [inFilter, { field: 'createdAt', operator: 'gte', value: date }],
      sorts: [sort],
    });

    list.push('b');
    date.setTime(1);
    inFilter.field = 'secret';
    sort.direction = 'desc';

    expect(criteria.filters).toEqual([
      { field: 'status', operator: 'in', value: ['a'] },
      { field: 'createdAt', operator: 'gte', value: new Date(0) },
    ]);
    expect(criteria.sorts).toEqual([{ field: 'price', direction: 'asc' }]);
  });

  it('freezes its filters, their lists and its sorts', () => {
    const criteria = new Criteria()
      .addFilter({ field: 'status', operator: 'in', value: ['a'] })
      .addSort({ field: 'price', direction: 'asc' });

    expect(Object.isFrozen(criteria.filters[0])).toBe(true);
    expect(Object.isFrozen(criteria.filters[0]?.value)).toBe(true);
    expect(Object.isFrozen(criteria.sorts[0])).toBe(true);
  });
});
