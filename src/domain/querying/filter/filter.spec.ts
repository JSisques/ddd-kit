import { describe, expectTypeOf, it } from 'vitest';

import type { IFilter } from './filter.js';

describe('IFilter', () => {
  it('takes a list with in, and only with in', () => {
    expectTypeOf<{ field: string; operator: 'in'; value: string[] }>().toExtend<IFilter>();
    expectTypeOf<{ field: string; operator: 'in'; value: string }>().not.toExtend<IFilter>();
    expectTypeOf<{ field: string; operator: 'neq'; value: string[] }>().not.toExtend<IFilter>();
    expectTypeOf<{ field: string; operator: 'gt'; value: string[] }>().not.toExtend<IFilter>();
  });

  it('takes one value with every other operator', () => {
    expectTypeOf<{ field: string; operator: 'eq'; value: null }>().toExtend<IFilter>();
    expectTypeOf<{ field: string; operator: 'neq'; value: boolean }>().toExtend<IFilter>();
    expectTypeOf<{ field: string; operator: 'gt' | 'lte'; value: Date | number }>().toExtend<IFilter>();
    expectTypeOf<{ field: string; operator: 'contains'; value: string }>().toExtend<IFilter>();
  });
});
