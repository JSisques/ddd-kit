import { convertFilterText, isYearInRange, type CriteriaProblem } from '../../application/querying/convert-filter-text.js';
import { CRITERIA_ISSUE_CODE } from '../../application/querying/criteria-issue-code.constants.js';
import { fieldTypeOf } from '../../application/querying/field-type-of.js';
import { filterRegistryProblem, sortRegistryProblem } from '../../application/querying/registry-problem.js';
import { Criteria } from '../../domain/querying/criteria/criteria.js';
import type { IFilter } from '../../domain/querying/filter/filter.js';
import { FILTER_OPERATOR } from '../../domain/querying/filter/filter-operator.constants.js';
import type { FilterValue } from '../../domain/querying/filter/filter-value.js';
import type { IPagination } from '../../domain/querying/pagination/pagination.js';
import { SORT_DIRECTION, type SortDirection } from '../../domain/querying/sort/sort-direction.constants.js';
import type { ISort } from '../../domain/querying/sort/sort.js';
import { InvalidRequestException, type IRequestIssue } from '../../application/exceptions/invalid-request.exception.js';
import { toPagination, type ICriteriaPaginationInput } from './pagination-input.js';
import type { FilterFieldType, IParseCriteriaOptions } from './parse-criteria.js';

/** A filter sent as an object: the typed shape of the `filter[<field>][<operator>]` parameters of ADR-0008. */
export interface ICriteriaFilterInput {
  readonly field: string;
  /** One of `FILTER_OPERATOR`. Checked at runtime, because arguments arrive from the wire. */
  readonly operator: string;
  /** Checked at runtime, because a JSON-like scalar can carry anything. An explicit `null` is a value; leaving it out is not. */
  readonly value: FilterValue;
}

/** A sort sent as an object. */
export interface ICriteriaSortInput {
  readonly field: string;
  /** One of `SORT_DIRECTION`. Checked at runtime, because arguments arrive from the wire. */
  readonly direction: string;
}

/** The structured arguments that describe a query, as a GraphQL query or an MCP tool takes them: filters, sorts and pagination. An explicit `null` counts as not given. */
export interface ICriteriaInput {
  readonly filters?: readonly ICriteriaFilterInput[] | null | undefined;
  readonly sorts?: readonly ICriteriaSortInput[] | null | undefined;
  readonly pagination?: ICriteriaPaginationInput | null | undefined;
}

const isListItem = (value: unknown): boolean => typeof value === 'string' || typeof value === 'number';

const isSingleValue = (value: unknown): boolean =>
  value === null || isListItem(value) || typeof value === 'boolean' || value instanceof Date;

/** What is wrong with the value of a filter, or `undefined` when its operator can take it. */
const valueIssue = (operator: string, value: unknown): CriteriaProblem | undefined => {
  if (value === undefined) return { detail: 'required', code: CRITERIA_ISSUE_CODE.VALUE_REQUIRED };
  if (operator === 'in') {
    if (!Array.isArray(value)) return { detail: 'in needs a list of values', code: CRITERIA_ISSUE_CODE.LIST_REQUIRED };
    if (value.every(isListItem)) return undefined;
    return { detail: 'in only takes strings and numbers', code: CRITERIA_ISSUE_CODE.INVALID_LIST_ITEM };
  }
  if (Array.isArray(value)) {
    return { detail: 'only in takes a list of values', code: CRITERIA_ISSUE_CODE.LIST_NOT_ALLOWED };
  }
  if (isSingleValue(value)) return undefined;
  return { detail: 'must be a string, number, boolean, date or null', code: CRITERIA_ISSUE_CODE.INVALID_VALUE };
};

/** Converts one value that arrived as text, as `parseCriteria` does. Other values are only checked. */
const convertItem = (value: unknown, type: FilterFieldType): { value: unknown } | { issue: CriteriaProblem } => {
  if (typeof value === 'string') return convertFilterText(value, type);
  if (typeof value === 'number' && !Number.isFinite(value)) {
    return { issue: { detail: 'not a finite number', code: CRITERIA_ISSUE_CODE.NOT_A_NUMBER } };
  }
  if (value instanceof Date && Number.isNaN(value.getTime())) {
    return { issue: { detail: 'not a valid date', code: CRITERIA_ISSUE_CODE.NOT_A_DATE } };
  }
  if (value instanceof Date && !isYearInRange(value)) {
    return { issue: { detail: 'not between the years 0001 and 9999', code: CRITERIA_ISSUE_CODE.NOT_A_DATE } };
  }
  return { value };
};

const convertValue = (value: FilterValue, type: FilterFieldType): { value: FilterValue } | { issue: CriteriaProblem } => {
  if (!Array.isArray(value)) return convertItem(value, type) as { value: FilterValue } | { issue: CriteriaProblem };
  if (type === 'date' || type === 'boolean') {
    return { issue: { detail: 'in only accepts string or number fields', code: CRITERIA_ISSUE_CODE.IN_NOT_ALLOWED } };
  }
  const items = value.map((item) => convertItem(item, type));
  const failed = items.find((item) => 'issue' in item);
  if (failed !== undefined) return failed as { issue: CriteriaProblem };
  return { value: items.map((item) => (item as { value: string | number }).value) };
};

/**
 * Builds a `Criteria` from structured arguments: filters, sorts and pagination as objects. GraphQL
 * resolvers and MCP tools use it; for a query string, use `parseCriteria`. Filters carry the typed shape of the
 * `filter[<field>][<operator>]=<value>` parameters `parseCriteria` reads; operators and directions are
 * checked against the kit's closed sets, values against `FilterValue`, and pagination follows the
 * `parseCriteria` rules for `page` and `pageSize`, with its `defaultPageSize` and
 * `maxPageSize`. The options are those of `parseCriteria`, with the same meaning. JSON, and a GraphQL
 * schema without a date scalar, send dates as text, which match no `Date`: declare those
 * fields by their type in the registry and their text is converted as `parseCriteria` does. Every field and operator is
 * checked with the context's `FilterFieldRegistry`, sorts included. Throws `InvalidRequestException` with
 * one issue per wrong argument.
 */
export function toCriteria(input: ICriteriaInput, options: IParseCriteriaOptions): Criteria {
  const issues: IRequestIssue[] = [];
  // The wire can carry null items where the schema makes them nullable.
  const filterItems: readonly (ICriteriaFilterInput | null)[] = input.filters ?? [];
  const sortItems: readonly (ICriteriaSortInput | null)[] = input.sorts ?? [];
  const filters = filterItems.flatMap((filter, index) => {
    const parameter = `filters[${index}]`;
    if (filter === null) {
      issues.push({ parameter, detail: 'must not be null', code: CRITERIA_ISSUE_CODE.MUST_NOT_BE_NULL });
      return [];
    }
    if (!(FILTER_OPERATOR as readonly string[]).includes(filter.operator)) {
      issues.push({
        parameter: `${parameter}.operator`,
        detail: `unknown operator "${filter.operator}"`,
        code: CRITERIA_ISSUE_CODE.UNKNOWN_OPERATOR,
      });
      return [];
    }
    const problem = valueIssue(filter.operator, filter.value);
    if (problem !== undefined) {
      issues.push({ parameter: `${parameter}.value`, ...problem });
      return [];
    }
    const converted = convertValue(filter.value, fieldTypeOf(filter.field, options));
    if ('issue' in converted) {
      issues.push({ parameter: `${parameter}.value`, ...converted.issue });
      return [];
    }
    // `valueIssue` has checked that the operator can take the value, and the conversion keeps a list a list.
    const typed = { field: filter.field, operator: filter.operator, value: converted.value } as IFilter;
    const notAllowed = filterRegistryProblem(options.fields, typed);
    if (notAllowed === undefined) return [typed];
    const wrong = notAllowed.code === CRITERIA_ISSUE_CODE.UNKNOWN_FIELD ? 'field' : 'operator';
    issues.push({ parameter: `${parameter}.${wrong}`, ...notAllowed });
    return [];
  });
  const sorts = sortItems.flatMap((sort, index) => {
    if (sort === null) {
      issues.push({ parameter: `sorts[${index}]`, detail: 'must not be null', code: CRITERIA_ISSUE_CODE.MUST_NOT_BE_NULL });
      return [];
    }
    if (!(SORT_DIRECTION as readonly string[]).includes(sort.direction)) {
      issues.push({
        parameter: `sorts[${index}].direction`,
        detail: `unknown direction "${sort.direction}"`,
        code: CRITERIA_ISSUE_CODE.UNKNOWN_SORT_DIRECTION,
      });
      return [];
    }
    const typed: ISort = { field: sort.field, direction: sort.direction as SortDirection };
    const notAllowed = sortRegistryProblem(options.fields, [typed]);
    if (notAllowed === undefined) return [typed];
    issues.push({ parameter: `sorts[${index}].field`, ...notAllowed });
    return [];
  });
  let pagination: IPagination | null = null;
  try {
    pagination = toPagination(input.pagination ?? {}, options);
  } catch (error) {
    if (!(error instanceof InvalidRequestException)) throw error;
    issues.push(...error.issues.map((issue) => ({ ...issue, parameter: `pagination.${issue.parameter}` })));
  }
  if (issues.length > 0) throw new InvalidRequestException(issues);
  return new Criteria({ filters, sorts, pagination });
}