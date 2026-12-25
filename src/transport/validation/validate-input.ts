import { InvalidRequestException, type IRequestIssue } from '../../application/exceptions/invalid-request.exception.js';
import type { IStandardIssue, IStandardSchemaV1, StandardOutput } from '../../application/validation/standard-schema.js';
import { toPointer } from '../../application/validation/json-pointer.js';

/** An issue as a schema library returns it: the spec only guarantees `message` and `path`, the rest is unknown. */
export type SchemaIssue = IStandardIssue & Readonly<Record<string, unknown>>;

export interface IValidateInputOptions {
  /**
   * Picks the `code` of each issue, instead of its own `code` property: `(issue) => issue.type` for Valibot,
   * or a mapping to codes of your own. An issue for which it returns anything but a string has no code.
   */
  codeOf?: (issue: SchemaIssue) => unknown;
}

const toRequestIssue = (issue: IStandardIssue, codeOf: (issue: SchemaIssue) => unknown): IRequestIssue => {
  const { message, path } = issue;
  const code = codeOf(issue as SchemaIssue);
  return {
    pointer: toPointer((path ?? []).map((segment) => (typeof segment === 'object' ? segment.key : segment))),
    detail: message,
    ...(typeof code === 'string' ? { code } : {}),
  };
};

/**
 * Validates request input with any Standard Schema v1 schema, synchronous or asynchronous, and returns
 * its typed output. Rejects with `InvalidRequestException` carrying every issue, each with a JSON
 * Pointer to its field, so `toProblemDetails` answers 400 with the failing fields. An issue with a string
 * `code`, as Zod and ArkType return them, keeps it; `codeOf` takes it from somewhere else.
 */
export async function validateInput<TSchema extends IStandardSchemaV1>(
  schema: TSchema,
  input: unknown,
  { codeOf = (issue) => issue.code }: IValidateInputOptions = {},
): Promise<StandardOutput<TSchema>> {
  const result = await schema['~standard'].validate(input);
  if (result.issues !== undefined) {
    throw new InvalidRequestException(result.issues.map((issue) => toRequestIssue(issue, codeOf)));
  }
  return result.value as StandardOutput<TSchema>;
}
