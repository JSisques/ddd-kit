import { Criteria } from '../../domain/querying/criteria/criteria.js';
import type { FilterFieldRegistry } from '../../domain/querying/filter-field-registry/filter-field-registry.js';
import { InvalidFilterFieldException } from '../../domain/querying/filter-field-registry/invalid-filter-field.exception.js';
import type { IFilter } from '../../domain/querying/filter/filter.js';
import { FILTER_OPERATOR, type FilterOperator } from '../../domain/querying/filter/filter-operator.constants.js';
import type { FilterListValue, FilterSingleValue } from '../../domain/querying/filter/filter-value.js';
import type { IPagination } from '../../domain/querying/pagination/pagination.js';
import type { ISort } from '../../domain/querying/sort/sort.js';
import { convertFilterText } from './convert-filter-text.js';
import { CRITERIA_ISSUE_CODE, type CriteriaIssueCode } from './criteria-issue-code.constants.js';

/** How the text of a filter value is converted. Fields not listed stay strings. */
export type FilterFieldType = 'string' | 'number' | 'boolean' | 'date';

export interface IParseCriteriaOptions {
  /** The fields and operators callers may use. Sorts are checked against it too. */
  fields: FilterFieldRegistry;
  fieldTypes?: Readonly<Record<string, FilterFieldType>>;
  /** Paginates every request: page 1 at this size when the query gives no pagination. */
  defaultPageSize?: number;
  maxPageSize?: number;
}

/** One wrong parameter of a query string. */
export interface ICriteriaIssue {
  /** The name of the parameter, such as `filter[total][gte]` or `page`. */
  readonly parameter: string;
  readonly detail: string;
  /** Which rule failed, so a client can translate the problem without reading `detail`. */
  readonly code: CriteriaIssueCode;
}

export interface IQueryStringCriteria {
  /** What the valid parameters describe. */
  readonly criteria: Criteria;
  /** Why each wrong parameter was left out. Empty when the whole query string is valid. */
  readonly issues: readonly ICriteriaIssue[];
}

const FILTER_KEY = /^filter\[([^\]]+)\]\[([^\]]+)\]$/;
const POSITIVE_INTEGER = /^[1-9]\d*$/;

interface IFilterGroup {
  readonly parameter: string;
  readonly field: string;
  readonly operator: FilterOperator;
  readonly values: string[];
}

/** Runs the registry rule on one filter or sort, and returns its message instead of throwing. */
const registryIssue = (fields: FilterFieldRegistry, criteria: Criteria): string | undefined => {
  try {
    fields.assertAllowed(criteria);
    return undefined;
  } catch (error) {
    if (error instanceof InvalidFilterFieldException) return error.message;
    throw error;
  }
};

/**
 * Reads a `Criteria` from a query string written as ADR-0008 describes:
 * `filter[<field>][<operator>]=<value>` (repeated for each value of `in`), `sort=-createdAt,name`,
 * `page` and `pageSize`. Pass the raw query string or `URLSearchParams`, not an object a framework
 * already parsed with its own bracket rules. Other parameters are ignored.
 *
 * Every field and operator is checked with the context's `FilterFieldRegistry`. A wrong parameter does
 * not throw: it is read as if it were not given, and reported in `issues`, so an old or hand-edited link
 * still opens. A wrong `page` or `pageSize` falls back to page 1 or `defaultPageSize`. On a server, use
 * `parseCriteria` from `transport`, which rejects the request instead.
 */
export function queryStringToCriteria(
  query: string | URLSearchParams,
  options: IParseCriteriaOptions,
): IQueryStringCriteria {
  const params = typeof query === 'string' ? new URLSearchParams(query.replace(/^\?/, '')) : query;
  const issues: ICriteriaIssue[] = [];
  const groups = new Map<string, IFilterGroup>();

  for (const [parameter, text] of params) {
    if (!parameter.startsWith('filter[')) continue;
    const match = FILTER_KEY.exec(parameter);
    if (match === null) {
      issues.push({ parameter, detail: 'expected filter[<field>][<operator>]', code: CRITERIA_ISSUE_CODE.MALFORMED_FILTER });
      continue;
    }
    const [, field = '', operator = ''] = match;
    if (!(FILTER_OPERATOR as readonly string[]).includes(operator)) {
      issues.push({ parameter, detail: `unknown operator "${operator}"`, code: CRITERIA_ISSUE_CODE.UNKNOWN_OPERATOR });
      continue;
    }
    const group = groups.get(parameter) ?? { parameter, field, operator: operator as FilterOperator, values: [] };
    group.values.push(text);
    groups.set(parameter, group);
  }

  const filters = [...groups.values()].flatMap((group) => {
    const filter = toFilter(group, options);
    if ('detail' in filter) {
      issues.push(filter);
      return [];
    }
    const detail = registryIssue(options.fields, new Criteria({ filters: [filter] }));
    if (detail === undefined) return [filter];
    const code = options.fields.has(filter.field)
      ? CRITERIA_ISSUE_CODE.OPERATOR_NOT_ALLOWED
      : CRITERIA_ISSUE_CODE.UNKNOWN_FIELD;
    issues.push({ parameter: group.parameter, detail, code });
    return [];
  });

  const sorts = parseSorts(params, options.fields, issues);
  const pagination = parsePagination(params, options, issues);

  return { criteria: new Criteria({ filters, sorts, pagination }), issues };
}

function toFilter(group: IFilterGroup, options: IParseCriteriaOptions): IFilter | ICriteriaIssue {
  const { parameter, field, operator, values } = group;
  const type = options.fieldTypes?.[field] ?? 'string';
  if (operator !== 'in' && values.length > 1) {
    return { parameter, detail: 'given more than once', code: CRITERIA_ISSUE_CODE.REPEATED_PARAMETER };
  }
  if (operator === 'in' && type !== 'string' && type !== 'number') {
    return { parameter, detail: 'in only accepts string or number fields', code: CRITERIA_ISSUE_CODE.IN_NOT_ALLOWED };
  }
  const converted = values.map((text) => convertFilterText(text, type));
  const failed = converted.find((result) => 'issue' in result);
  if (failed !== undefined && 'issue' in failed) return { parameter, ...failed.issue };
  const typed = converted.map((result) => ('value' in result ? result.value : ''));
  if (operator === 'in') return { field, operator, value: typed as FilterListValue };
  return { field, operator, value: typed[0] as FilterSingleValue };
}

function parseSorts(params: URLSearchParams, fields: FilterFieldRegistry, issues: ICriteriaIssue[]): ISort[] {
  const all = params.getAll('sort');
  if (all.length === 0) return [];
  if (all.length > 1) {
    issues.push({ parameter: 'sort', detail: 'given more than once', code: CRITERIA_ISSUE_CODE.REPEATED_PARAMETER });
    return [];
  }
  const text = all[0] ?? '';
  const sorts = text.split(',').map((part): ISort | undefined => {
    const descending = part.startsWith('-');
    const field = descending ? part.slice(1) : part;
    return field === '' ? undefined : { field, direction: descending ? 'desc' : 'asc' };
  });
  if (sorts.includes(undefined)) {
    issues.push({ parameter: 'sort', detail: `empty field in "${text}"`, code: CRITERIA_ISSUE_CODE.EMPTY_SORT_FIELD });
    return [];
  }
  const valid = sorts as ISort[];
  const detail = registryIssue(fields, new Criteria({ sorts: valid }));
  if (detail === undefined) return valid;
  // The registry has no operators for a sort: only an unknown field fails.
  issues.push({ parameter: 'sort', detail, code: CRITERIA_ISSUE_CODE.UNKNOWN_FIELD });
  return [];
}

function parsePositiveInteger(params: URLSearchParams, parameter: string, issues: ICriteriaIssue[]): number | undefined {
  const text = params.get(parameter);
  if (text === null) return undefined;
  if (!POSITIVE_INTEGER.test(text)) {
    issues.push({
      parameter,
      detail: `"${text}" is not a positive integer`,
      code: CRITERIA_ISSUE_CODE.NOT_A_POSITIVE_INTEGER,
    });
    return undefined;
  }
  const value = Number(text);
  if (Number.isSafeInteger(value)) return value;
  issues.push({ parameter, detail: 'too large', code: CRITERIA_ISSUE_CODE.NUMBER_TOO_LARGE });
  return undefined;
}

function parsePagination(
  params: URLSearchParams,
  options: IParseCriteriaOptions,
  issues: ICriteriaIssue[],
): IPagination | null {
  const hasPage = params.has('page');
  const hasPageSize = params.has('pageSize');
  const page = parsePositiveInteger(params, 'page', issues);
  const requested = parsePositiveInteger(params, 'pageSize', issues);
  const asked = hasPageSize ? requested : options.defaultPageSize;
  const limit = options.maxPageSize ?? Infinity;
  const malformed = (hasPage && page === undefined) || (hasPageSize && requested === undefined);
  if (!malformed) {
    if (asked === undefined && hasPage) {
      issues.push({ parameter: 'pageSize', detail: 'required with page', code: CRITERIA_ISSUE_CODE.PAGE_SIZE_REQUIRED });
    }
    if (asked !== undefined && asked > limit) {
      issues.push({
        parameter: 'pageSize',
        detail: `must be at most ${limit}`,
        code: CRITERIA_ISSUE_CODE.PAGE_SIZE_ABOVE_LIMIT,
      });
    }
  }
  const pageSize = [asked, options.defaultPageSize].find((size) => size !== undefined && size <= limit);
  return pageSize === undefined ? null : { page: page ?? 1, pageSize };
}
