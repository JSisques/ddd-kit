import type { CriteriaProblem } from '../../application/querying/convert-filter-text.js';
import { CRITERIA_ISSUE_CODE } from '../../application/querying/criteria-issue-code.constants.js';
import type { IPagination } from '../../domain/querying/pagination/pagination.js';
import { InvalidRequestException, type IRequestIssue } from '../errors/invalid-request.exception.js';
import type { IParseCriteriaOptions } from '../querying/parse-criteria.js';

/** Pagination arguments of a GraphQL query, in the kit's 1-based page model. An explicit `null` counts as not given. */
export interface IGraphQLPaginationInput {
  /** 1-based page number. Defaults to 1 when only `pageSize` is given. */
  readonly page?: number | null | undefined;
  readonly pageSize?: number | null | undefined;
}

/** The page size options of `parseCriteria`. With `defaultPageSize`, every query is paginated. */
export type GraphQLPaginationOptions = Pick<IParseCriteriaOptions, 'defaultPageSize' | 'maxPageSize'>;

/** What is wrong with a page or a page size, or `undefined`. `Criteria` accepts only safe integers. */
const problemOf = (value: number, max = Infinity): CriteriaProblem | undefined => {
  if (!Number.isInteger(value) || value < 1) {
    return { detail: `"${value}" is not a positive integer`, code: CRITERIA_ISSUE_CODE.NOT_A_POSITIVE_INTEGER };
  }
  if (!Number.isSafeInteger(value)) return { detail: 'too large', code: CRITERIA_ISSUE_CODE.NUMBER_TOO_LARGE };
  if (value <= max) return undefined;
  return { detail: `must be at most ${max}`, code: CRITERIA_ISSUE_CODE.PAGE_SIZE_ABOVE_LIMIT };
};

/**
 * Turns the pagination arguments of a GraphQL query into the kit's `IPagination`, with the rules
 * `parseCriteria` applies to `page` and `pageSize`: `page` is 1-based and needs `pageSize` or
 * `defaultPageSize`, `pageSize` alone means page 1, and `maxPageSize` caps the size. Returns `null`
 * when the query gives neither argument and there is no `defaultPageSize`. graphql-js omits omitted
 * arguments, but clients may send an explicit `null`, which counts as not given.
 * Throws `InvalidRequestException` with one issue per wrong argument.
 */
export function toPagination(input: IGraphQLPaginationInput, options: GraphQLPaginationOptions = {}): IPagination | null {
  const page = input.page ?? undefined;
  const pageSize = input.pageSize ?? options.defaultPageSize;
  if (page === undefined && pageSize === undefined) return null;
  const issues: IRequestIssue[] = [];
  const pageProblem = page === undefined ? undefined : problemOf(page);
  if (pageProblem !== undefined) issues.push({ parameter: 'page', ...pageProblem });
  const pageSizeProblem =
    pageSize === undefined
      ? { detail: 'required with page', code: CRITERIA_ISSUE_CODE.PAGE_SIZE_REQUIRED }
      : problemOf(pageSize, options.maxPageSize);
  if (pageSizeProblem !== undefined) issues.push({ parameter: 'pageSize', ...pageSizeProblem });
  if (issues.length > 0) throw new InvalidRequestException(issues);
  // No issue means there is a `pageSize`, given or by default.
  return { page: page ?? 1, pageSize: pageSize as number };
}