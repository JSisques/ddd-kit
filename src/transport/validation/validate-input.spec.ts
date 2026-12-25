import { describe, expect, expectTypeOf, it } from 'vitest';

import { InvalidRequestException } from '../../application/exceptions/invalid-request.exception.js';
import type { IStandardIssue, IStandardResult, IStandardSchemaV1 } from '../../application/validation/standard-schema.js';
import { validateInput } from './validate-input.js';

interface IOrderInput {
  sku: string;
  quantity: number;
}

/** A hand-written schema, as Zod, Valibot or ArkType would expose it. */
function orderSchema(mode: 'sync' | 'async' = 'sync'): IStandardSchemaV1<unknown, IOrderInput> {
  const check = (value: unknown): IStandardResult<IOrderInput> => {
    const input = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
    const issues: IStandardIssue[] = [];
    if (typeof input.sku !== 'string') issues.push({ message: 'must be a string', path: ['sku'] });
    if (typeof input.quantity !== 'number') issues.push({ message: 'must be a number', path: [{ key: 'quantity' }] });
    return issues.length > 0 ? { issues } : { value: { sku: input.sku as string, quantity: input.quantity as number } };
  };
  return {
    '~standard': {
      version: 1,
      vendor: 'test',
      validate: (value) => (mode === 'sync' ? check(value) : Promise.resolve(check(value))),
    },
  };
}

const failing = (issues: IStandardIssue[]): IStandardSchemaV1 => ({
  '~standard': { version: 1, vendor: 'test', validate: () => ({ issues }) },
});

async function issuesOf(promise: Promise<unknown>) {
  const error: unknown = await promise.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(InvalidRequestException);
  return (error as InvalidRequestException).issues;
}

describe('validateInput', () => {
  it.each(['sync', 'async'] as const)('returns the typed output of a valid %s schema', async (mode) => {
    const output = await validateInput(orderSchema(mode), { sku: 'book', quantity: 2 });

    expect(output).toEqual({ sku: 'book', quantity: 2 });
    expectTypeOf(output).toEqualTypeOf<IOrderInput>();
  });

  it.each(['sync', 'async'] as const)('rejects with every failing field of a %s schema', async (mode) => {
    await expect(issuesOf(validateInput(orderSchema(mode), {}))).resolves.toEqual([
      { pointer: '#/sku', detail: 'must be a string' },
      { pointer: '#/quantity', detail: 'must be a number' },
    ]);
  });

  it('points at nested fields and array items', async () => {
    const schema = failing([{ message: 'required', path: ['items', 0, { key: 'sku' }] }]);

    await expect(issuesOf(validateInput(schema, {}))).resolves.toEqual([{ pointer: '#/items/0/sku', detail: 'required' }]);
  });

  it('points at the whole body when an issue has no path', async () => {
    const schema = failing([{ message: 'must be an object' }, { message: 'empty', path: [] }]);

    await expect(issuesOf(validateInput(schema, 'x'))).resolves.toEqual([
      { pointer: '#', detail: 'must be an object' },
      { pointer: '#', detail: 'empty' },
    ]);
  });

  it('escapes keys as RFC 6901 requires, then encodes them for a URI fragment', async () => {
    const schema = failing([{ message: 'bad', path: ['a/b', 'c~d', 'e f', Symbol('g')] }]);

    await expect(issuesOf(validateInput(schema, {}))).resolves.toEqual([
      { pointer: '#/a~1b/c~0d/e%20f/Symbol(g)', detail: 'bad' },
    ]);
  });

  it('replaces a lone surrogate, which a URI cannot carry, instead of failing', async () => {
    const schema = failing([{ message: 'unknown key', path: ['\ud800', 'ok'] }]);

    await expect(issuesOf(validateInput(schema, JSON.parse('{"\\ud800":"x"}')))).resolves.toEqual([
      { pointer: '#/%EF%BF%BD/ok', detail: 'unknown key' },
    ]);
  });

  it('keeps the string code a schema library adds to its issues', async () => {
    const issue = { message: 'too short', path: ['name'], code: 'too_small' };

    await expect(issuesOf(validateInput(failing([issue]), {}))).resolves.toEqual([
      { pointer: '#/name', detail: 'too short', code: 'too_small' },
    ]);
  });

  it('leaves out a code that is not a string', async () => {
    const issue = { message: 'too short', path: ['name'], code: 42 };

    const [found] = await issuesOf(validateInput(failing([issue]), {}));

    expect(found).toStrictEqual({ pointer: '#/name', detail: 'too short' });
  });

  it('takes the code from codeOf instead, when given', async () => {
    const schema = failing([
      { message: 'too short', path: ['name'], code: 'ignored', type: 'min_length' } as IStandardIssue,
      { message: 'bad', path: ['age'], code: 'ignored' } as IStandardIssue,
    ]);

    const issues = await issuesOf(validateInput(schema, {}, { codeOf: (issue) => issue.type }));

    expect(issues).toStrictEqual([
      { pointer: '#/name', detail: 'too short', code: 'min_length' },
      { pointer: '#/age', detail: 'bad' },
    ]);
  });
});
