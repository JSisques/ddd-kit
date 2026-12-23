import { queryStringToCriteria, type IParseCriteriaOptions } from '../../application/querying/query-string-to-criteria.js';
import type { Criteria } from '../../domain/querying/criteria/criteria.js';
import { InvalidRequestException } from '../errors/invalid-request.exception.js';

export type { FilterFieldType, IParseCriteriaOptions } from '../../application/querying/query-string-to-criteria.js';

/**
 * Reads a `Criteria` from a query string written as ADR-0008 describes:
 * `filter[<field>][<operator>]=<value>` (repeated for each value of `in`), `sort=-createdAt,name`,
 * `page` and `pageSize`. Pass the raw query string or `URLSearchParams`, not an object a framework
 * already parsed with its own bracket rules. Other parameters are ignored.
 *
 * Every field and operator is checked with the context's `FilterFieldRegistry`. Throws
 * `InvalidRequestException` with one issue per wrong parameter.
 */
export function parseCriteria(query: string | URLSearchParams, options: IParseCriteriaOptions): Criteria {
  const { criteria, issues } = queryStringToCriteria(query, options);
  if (issues.length > 0) throw new InvalidRequestException(issues);
  return criteria;
}
