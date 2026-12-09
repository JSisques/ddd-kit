import { describe, expect, expectTypeOf, it } from 'vitest';

import type { ISort } from './sort.js';
import { SORT_DIRECTIONS, type SortDirection } from './sort-direction.js';

describe('SortDirection', () => {
  it('lists the allowed directions at runtime', () => {
    expect(SORT_DIRECTIONS).toEqual(['asc', 'desc']);
  });

  it('derives the type from the runtime list', () => {
    expectTypeOf<SortDirection>().toEqualTypeOf<'asc' | 'desc'>();
    expectTypeOf<ISort['direction']>().toEqualTypeOf<SortDirection>();
  });
});
