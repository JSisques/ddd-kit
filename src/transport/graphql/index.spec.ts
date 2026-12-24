import { describe, expect, expectTypeOf, it } from 'vitest';

import * as transport from '../index.js';
import * as graphql from './index.js';

describe('criteria inputs of the graphql subpath', () => {
  it('are the functions of the transport subpath', () => {
    expect(graphql.toCriteria).toBe(transport.toCriteria);
    expect(graphql.toPagination).toBe(transport.toPagination);
  });

  it('keep their type names as aliases', () => {
    expectTypeOf<graphql.IGraphQLCriteriaInput>().toEqualTypeOf<transport.ICriteriaInput>();
    expectTypeOf<graphql.IGraphQLFilterInput>().toEqualTypeOf<transport.ICriteriaFilterInput>();
    expectTypeOf<graphql.IGraphQLSortInput>().toEqualTypeOf<transport.ICriteriaSortInput>();
    expectTypeOf<graphql.IGraphQLPaginationInput>().toEqualTypeOf<transport.ICriteriaPaginationInput>();
    expectTypeOf<graphql.GraphQLCriteriaOptions>().toEqualTypeOf<transport.IParseCriteriaOptions>();
    expectTypeOf<graphql.GraphQLPaginationOptions>().toEqualTypeOf<
      Pick<transport.IParseCriteriaOptions, 'defaultPageSize' | 'maxPageSize'>
    >();
  });
});
