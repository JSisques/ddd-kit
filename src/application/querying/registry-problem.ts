import { Criteria } from '../../domain/querying/criteria/criteria.js';
import type { FilterFieldRegistry } from '../../domain/querying/filter-field-registry/filter-field-registry.js';
import { InvalidFilterFieldException } from '../../domain/querying/filter-field-registry/invalid-filter-field.exception.js';
import type { IFilter } from '../../domain/querying/filter/filter.js';
import type { ISort } from '../../domain/querying/sort/sort.js';
import type { CriteriaProblem } from './convert-filter-text.js';
import { CRITERIA_ISSUE_CODE } from './criteria-issue-code.constants.js';

const messageOf = (fields: FilterFieldRegistry, criteria: Criteria): string | undefined => {
  try {
    fields.assertAllowed(criteria);
    return undefined;
  } catch (error) {
    if (error instanceof InvalidFilterFieldException) return error.message;
    throw error;
  }
};

/** Runs the registry rule on one filter, and returns what is wrong instead of throwing. */
export const filterRegistryProblem = (fields: FilterFieldRegistry, filter: IFilter): CriteriaProblem | undefined => {
  const detail = messageOf(fields, new Criteria({ filters: [filter] }));
  if (detail === undefined) return undefined;
  const known = fields.has(filter.field);
  return { detail, code: known ? CRITERIA_ISSUE_CODE.OPERATOR_NOT_ALLOWED : CRITERIA_ISSUE_CODE.UNKNOWN_FIELD };
};

/** The same for sorts. The registry has no operators for a sort: only an unknown field fails. */
export const sortRegistryProblem = (fields: FilterFieldRegistry, sorts: readonly ISort[]): CriteriaProblem | undefined => {
  const detail = messageOf(fields, new Criteria({ sorts }));
  return detail === undefined ? undefined : { detail, code: CRITERIA_ISSUE_CODE.UNKNOWN_FIELD };
};
