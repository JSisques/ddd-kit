// The GraphQL subpath: Criteria and pagination inputs for GraphQL resolvers, and the mapping of the
// kit's exceptions to GraphQL errors. The only subpath that imports the `graphql` package, an
// optional peer dependency. The inputs live in the transport subpath; here they keep their GraphQL names.
import type { IParseCriteriaOptions } from '../querying/parse-criteria.js';

export * from './graphql-error.js';
export {
  toCriteria,
  type ICriteriaFilterInput as IGraphQLFilterInput,
  type ICriteriaInput as IGraphQLCriteriaInput,
  type ICriteriaSortInput as IGraphQLSortInput,
} from '../querying/criteria-input.js';
export { toPagination, type ICriteriaPaginationInput as IGraphQLPaginationInput } from '../querying/pagination-input.js';

/** The options of `parseCriteria`, with the same meaning. `fields` and the page size limits are required, so no query skips them. */
export type GraphQLCriteriaOptions = IParseCriteriaOptions;

/** The page size options of `parseCriteria`. Both are required, so every query is paginated and has a limit. */
export type GraphQLPaginationOptions = Pick<IParseCriteriaOptions, 'defaultPageSize' | 'maxPageSize'>;
