import { InvalidRequestException, type IRequestIssue } from '../errors/invalid-request.exception.js';
import type { IStandardIssue, IStandardSchemaV1, StandardOutput } from '../../application/validation/standard-schema.js';

/**
 * RFC 6901 escaping (`~` and `/`), then percent-encoding for the URI fragment form. A lone surrogate,
 * which a JSON key can carry and `encodeURIComponent` refuses, becomes U+FFFD.
 */
const pointerToken = (segment: NonNullable<IStandardIssue['path']>[number]): string => {
  const key = typeof segment === 'object' ? segment.key : segment;
  return encodeURIComponent(String(key).toWellFormed().replaceAll('~', '~0').replaceAll('/', '~1'));
};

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
    pointer: path === undefined || path.length === 0 ? '#' : `#/${path.map(pointerToken).join('/')}`,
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
