import type { IRequestIssue } from '../../application/exceptions/invalid-request.exception.js';
import type { IStandardIssue } from '../../application/validation/standard-schema.js';
import { toPointer } from '../../application/validation/json-pointer.js';
import type { SchemaIssue } from './validate-input.js';

/** An issue of a schema as a problem of an invalid request. By default its `code` is the one of the issue. */
export const toRequestIssue = (
  issue: IStandardIssue,
  codeOf: (issue: SchemaIssue) => unknown = (schemaIssue) => schemaIssue.code,
): IRequestIssue => {
  const { message, path } = issue;
  const code = codeOf(issue as SchemaIssue);
  return {
    pointer: toPointer((path ?? []).map((segment) => (typeof segment === 'object' ? segment.key : segment))),
    detail: message,
    ...(typeof code === 'string' ? { code } : {}),
  };
};
