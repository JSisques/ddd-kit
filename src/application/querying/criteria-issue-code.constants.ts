/**
 * The `code` of each problem the kit finds in the filters, sorts and pagination of a request, from a query
 * string or GraphQL arguments. Stable, so a client can use them as translation keys.
 */
export const CRITERIA_ISSUE_CODE = {
  /** A filter parameter is not `filter[<field>][<operator>]`. */
  MALFORMED_FILTER: 'MALFORMED_FILTER',
  /** The operator is not one of `FILTER_OPERATOR`. */
  UNKNOWN_OPERATOR: 'UNKNOWN_OPERATOR',
  /** The direction is not one of `SORT_DIRECTION`. */
  UNKNOWN_SORT_DIRECTION: 'UNKNOWN_SORT_DIRECTION',
  /** The `FilterFieldRegistry` does not have the field of a filter or a sort. */
  UNKNOWN_FIELD: 'UNKNOWN_FIELD',
  /** The `FilterFieldRegistry` has the field, but not with this operator. */
  OPERATOR_NOT_ALLOWED: 'OPERATOR_NOT_ALLOWED',
  /** A parameter that takes one value is given more than once. */
  REPEATED_PARAMETER: 'REPEATED_PARAMETER',
  /** `sort` has an empty field, such as in `name,`. */
  EMPTY_SORT_FIELD: 'EMPTY_SORT_FIELD',
  /** `in` is used on a date or boolean field. */
  IN_NOT_ALLOWED: 'IN_NOT_ALLOWED',
  /** The value of a filter is not a finite number. */
  NOT_A_NUMBER: 'NOT_A_NUMBER',
  /** The value of a filter is not `true` or `false`. */
  NOT_A_BOOLEAN: 'NOT_A_BOOLEAN',
  /** The value of a filter is not a valid date, or it is outside the years 0001 to 9999. */
  NOT_A_DATE: 'NOT_A_DATE',
  /** The text of a filter has a NUL character. */
  NUL_NOT_ALLOWED: 'NUL_NOT_ALLOWED',
  /** A filter or a sort of the list is `null`. */
  MUST_NOT_BE_NULL: 'MUST_NOT_BE_NULL',
  /** A filter has no value. */
  VALUE_REQUIRED: 'VALUE_REQUIRED',
  /** `in` is given a single value. */
  LIST_REQUIRED: 'LIST_REQUIRED',
  /** An operator other than `in` is given a list. */
  LIST_NOT_ALLOWED: 'LIST_NOT_ALLOWED',
  /** The list of `in` has something that is not a string or a number. */
  INVALID_LIST_ITEM: 'INVALID_LIST_ITEM',
  /** The value of a filter is not a string, number, boolean, date or `null`. */
  INVALID_VALUE: 'INVALID_VALUE',
  /** `page` or `pageSize` is not a positive integer. */
  NOT_A_POSITIVE_INTEGER: 'NOT_A_POSITIVE_INTEGER',
  /** `page` or `pageSize` is above the largest safe integer. */
  NUMBER_TOO_LARGE: 'NUMBER_TOO_LARGE',
  /** `page` is given without `pageSize`, and there is no default. Only `queryStringToCriteria` can have none. */
  PAGE_SIZE_REQUIRED: 'PAGE_SIZE_REQUIRED',
  /** `pageSize` is above `maxPageSize`. */
  PAGE_SIZE_ABOVE_LIMIT: 'PAGE_SIZE_ABOVE_LIMIT',
} as const;

export type CriteriaIssueCode = (typeof CRITERIA_ISSUE_CODE)[keyof typeof CRITERIA_ISSUE_CODE];
