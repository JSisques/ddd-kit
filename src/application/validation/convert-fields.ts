import { DomainException } from '../../domain/value-objects/domain.exception.js';
import { InvalidRequestException, type IRequestIssue } from '../exceptions/invalid-request.exception.js';
import { toPointer } from './json-pointer.js';

/** One function for each field of `TInput` to convert. */
export type FieldConverters<TInput> = { readonly [K in keyof TInput]?: (value: TInput[K]) => unknown };

/** What the functions of `convertFields` return, under the name of each field. */
export type ConvertedFields<TConverters> = {
  -readonly [K in keyof TConverters]: TConverters[K] extends (value: never) => infer TOutput ? TOutput : never;
};

/** The problems of one field, or `undefined` when the error is not about its value. */
const issuesOf = (key: PropertyKey, error: unknown): readonly IRequestIssue[] | undefined => {
  const pointer = toPointer([key]);
  if (error instanceof DomainException) return [{ pointer, detail: error.message, code: error.code }];
  // A nested conversion failed: its pointers start at this field.
  if (error instanceof InvalidRequestException) {
    return error.issues.map((issue) =>
      issue.pointer === undefined ? issue : { ...issue, pointer: pointer + issue.pointer.slice(1) },
    );
  }
  return undefined;
};

/** Runs every conversion, and throws the problems of all of them together. */
const convertAll = <TKey extends PropertyKey>(conversions: readonly (readonly [TKey, () => unknown])[]) => {
  const issues: IRequestIssue[] = [];
  const converted: [TKey, unknown][] = [];
  for (const [key, convert] of conversions) {
    try {
      converted.push([key, convert()]);
    } catch (error) {
      const found = issuesOf(key, error);
      if (found === undefined) throw error;
      issues.push(...found);
    }
  }
  if (issues.length > 0) throw new InvalidRequestException(issues);
  return converted;
};

/**
 * Converts the fields of the input of a command, usually to value objects, with one function per field, and
 * returns the results under the same names. When a function throws a `DomainException`, the rest still run, and
 * it throws one `InvalidRequestException` with a problem per wrong field: its `pointer`, such as `#/title`, and
 * the `code` and message of the exception. Any other error is thrown as it is.
 *
 * A function can call `convertFields` or `convertItems` for a nested object or a list. The pointers use the names
 * of the input, so it should have those of the request.
 */
export function convertFields<TInput extends object, TConverters extends FieldConverters<TInput>>(
  input: TInput,
  converters: TConverters & Readonly<Record<Exclude<keyof TConverters, keyof TInput>, never>>,
): ConvertedFields<TConverters> {
  const entries = Object.entries(converters) as [keyof TInput & string, (value: unknown) => unknown][];
  const converted = convertAll(entries.map(([key, convert]) => [key, () => convert(input[key])]));
  return Object.fromEntries(converted) as ConvertedFields<TConverters>;
}

/** The same as `convertFields` for the items of a list: each problem has the position of its item, as in `#/1`. */
export function convertItems<TItem, TOutput>(items: readonly TItem[], convert: (item: TItem) => TOutput): TOutput[] {
  return convertAll(items.map((item, index) => [index, () => convert(item)] as const)).map(([, item]) => item as TOutput);
}
