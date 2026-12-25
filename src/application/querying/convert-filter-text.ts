import type { FilterFieldType } from '../../domain/querying/filter/filter-operators-by-type.constants.js';
import { CRITERIA_ISSUE_CODE } from './criteria-issue-code.constants.js';
import type { ICriteriaIssue } from './query-string-to-criteria.js';

/** What is wrong, without the parameter it is wrong in. */
export type CriteriaProblem = Omit<ICriteriaIssue, 'parameter'>;

type Converted = { value: string | number | boolean | Date } | { issue: CriteriaProblem };

// ISO 8601: a date, or a date and time with an offset. A year can have a sign and six digits; `isYearInRange` limits it.
const ISO_DATE =
  /^((?:\d{4}|[+-]\d{6})-(?:0[1-9]|1[0-2])-(\d{2}))(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d))?$/;

/** Whether the text has a NUL character, which PostgreSQL does not store. */
export const hasNul = (text: string): boolean => text.includes('\0');

/** Whether a valid date is, in UTC, in the years 0001 to 9999: the ones ISO 8601 writes with four digits and PostgreSQL reads. */
export const isYearInRange = (date: Date): boolean => date.getUTCFullYear() >= 1 && date.getUTCFullYear() <= 9999;

// What `String` writes for a finite number, exponent notation included; `Number` alone also reads hex and blanks.
const DECIMAL = /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/;

const toDate = (text: string): Date | undefined => {
  const [, datePart, day] = ISO_DATE.exec(text) ?? [];
  // `Date` rolls a day the month does not have into the next month.
  if (datePart === undefined || new Date(datePart).getUTCDate() !== Number(day)) return undefined;
  const value = new Date(text);
  return Number.isNaN(value.getTime()) ? undefined : value;
};

/** Converts the text of a filter value to the type of its field, or says what is wrong with it. */
export const convertFilterText = (text: string, type: FilterFieldType): Converted => {
  if (type === 'number') {
    const value = Number(text);
    if (DECIMAL.test(text) && Number.isFinite(value)) return { value };
    return { issue: { detail: `"${text}" is not a number`, code: CRITERIA_ISSUE_CODE.NOT_A_NUMBER } };
  }
  if (type === 'boolean') {
    if (text === 'true' || text === 'false') return { value: text === 'true' };
    return { issue: { detail: `"${text}" is not true or false`, code: CRITERIA_ISSUE_CODE.NOT_A_BOOLEAN } };
  }
  if (type === 'date') {
    const value = toDate(text);
    if (value === undefined) {
      return { issue: { detail: `"${text}" is not a date`, code: CRITERIA_ISSUE_CODE.NOT_A_DATE } };
    }
    if (isYearInRange(value)) return { value };
    return {
      issue: { detail: `"${text}" is not between the years 0001 and 9999`, code: CRITERIA_ISSUE_CODE.NOT_A_DATE },
    };
  }
  if (hasNul(text)) {
    return { issue: { detail: 'must not have a NUL character', code: CRITERIA_ISSUE_CODE.NUL_NOT_ALLOWED } };
  }
  return { value: text };
};
