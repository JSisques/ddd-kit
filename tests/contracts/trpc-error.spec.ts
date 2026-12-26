import { initTRPC, TRPCError, type inferRouterError } from '@trpc/server';
import { fetchRequestHandler } from '@trpc/server/adapters/fetch';
import { describe, expect, expectTypeOf, it } from 'vitest';

import { ApplicationException } from '../../src/application/index.js';
import { toProblemDetailsError, toProblemDetailsErrorFromTRPC } from '../../src/presentation/index.js';
import { ErrorStatusRegistry, InvalidRequestException, toProblemDetails, validateInput } from '../../src/transport/index.js';
import type { IStandardSchemaV1 } from '../../src/transport/index.js';
import { trpcErrorFormatter, type ITRPCProblem } from '../../src/transport/trpc/index.js';

class OrderException extends ApplicationException<string> {
  constructor(code: string) {
    super(code, `order failed: ${code}`);
  }
}

const HIDDEN = 'An unexpected error occurred.';

const registry = new ErrorStatusRegistry({ ORDER_NOT_FOUND: 404, ORDER_GONE: 410, ORDER_TEAPOT: 418 });

const standardSchema: IStandardSchemaV1<{ sku: string }> = {
  '~standard': {
    version: 1,
    vendor: 'test',
    validate: () => ({ issues: [{ message: 'required', path: ['sku'] }] }),
  },
};

const zodLike = {
  parse: (): { items: string[] } => {
    throw Object.assign(new Error('rejected'), {
      issues: [{ message: 'too short', path: ['items', 0, 'sku'], code: 'too_small' }],
    });
  },
};

const brokenParser = (): string => {
  throw new Error('password is hunter2');
};

const thrown = {
  notFound: new OrderException('ORDER_NOT_FOUND'),
  gone: new OrderException('ORDER_GONE'),
  teapot: new OrderException('ORDER_TEAPOT'),
  unregistered: new OrderException('ORDER_BROKEN'),
  invalid: new InvalidRequestException([{ pointer: '#/sku', detail: 'unknown', code: 'unknown_sku' }]),
  foreign: new Error('password is hunter2'),
  conflict: new TRPCError({ code: 'CONFLICT', message: 'already placed' }),
};

const t = initTRPC.create({ isDev: true, errorFormatter: trpcErrorFormatter(registry) });

const fail = (error: Error) =>
  t.procedure.mutation(() => {
    throw error;
  });

const router = t.router({
  notFound: fail(thrown.notFound),
  gone: fail(thrown.gone),
  teapot: fail(thrown.teapot),
  unregistered: fail(thrown.unregistered),
  invalid: fail(thrown.invalid),
  foreign: fail(thrown.foreign),
  conflict: fail(thrown.conflict),
  standardSchema: t.procedure.input(standardSchema).mutation(() => null),
  zodLike: t.procedure.input(zodLike).mutation(() => null),
  validated: t.procedure.input((raw) => validateInput(standardSchema, raw)).mutation(() => null),
  brokenParser: t.procedure.input(brokenParser).mutation(() => null),
  conflictParser: t.procedure
    .input((): string => {
      throw thrown.conflict;
    })
    .mutation(() => null),
  badOutput: t.procedure
    .output((value: unknown): string => {
      throw new Error(`password is ${String(value)}`);
    })
    .mutation(() => 'hunter2'),
});

const call = async (path: keyof typeof router._def.procedures) => {
  const errors: TRPCError[] = [];
  const response = await fetchRequestHandler({
    endpoint: '/trpc',
    req: new Request(`http://localhost/trpc/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    }),
    router,
    onError: ({ error }) => {
      errors.push(error);
    },
  });
  const body: unknown = await response.json();
  return { status: response.status, body, errors };
};

/** The wire body. `isDev` adds the stack, which stays only when the message is the one that was thrown. */
const wire = (
  path: string,
  trpc: { code: string; number: number; status: number; message: string },
  problem: Readonly<Record<string, unknown>>,
  { stack = trpc.status < 500 }: { stack?: boolean } = {},
) => ({
  error: {
    message: trpc.message,
    code: trpc.number,
    data: {
      code: trpc.code,
      httpStatus: trpc.status,
      path,
      ...(stack ? { stack: expect.any(String) as unknown } : {}),
      problem,
    },
  },
});

const invalid = (problems: number) => ({
  code: 'BAD_REQUEST',
  number: -32600,
  status: 400,
  message: `The request is not valid: ${problems} ${problems === 1 ? 'problem' : 'problems'}`,
});

const internal = { code: 'INTERNAL_SERVER_ERROR', number: -32603, status: 500, message: HIDDEN };

describe('tRPC error contract', () => {
  it.each([
    [
      'notFound',
      { code: 'NOT_FOUND', number: -32004, status: 404, message: 'order failed: ORDER_NOT_FOUND' },
      { code: 'ORDER_NOT_FOUND', status: 404 },
    ],
    [
      'gone',
      { code: 'BAD_REQUEST', number: -32600, status: 410, message: 'order failed: ORDER_GONE' },
      { code: 'ORDER_GONE', status: 410 },
    ],
    [
      'invalid',
      invalid(1),
      { code: 'INVALID_REQUEST', status: 400, errors: [{ pointer: '#/sku', detail: 'unknown', code: 'unknown_sku' }] },
    ],
    ['foreign', internal, { code: 'INTERNAL_ERROR', status: 500 }],
    ['unregistered', internal, { code: 'ORDER_BROKEN', status: 500 }],
  ] as const)('answers the %s exception', async (path, trpc, problem) => {
    const { status, body, errors } = await call(path);

    expect(status).toBe(trpc.status);
    expect(body).toEqual(wire(path, trpc, problem));
    expect(errors.map((error) => error.cause)).toEqual([thrown[path]]);
    expect(errors[0]?.cause).toBe(thrown[path]);
  });

  it.each([
    ['standardSchema', false, [{ pointer: '#/sku', detail: 'required' }]],
    ['zodLike', false, [{ pointer: '#/items/0/sku', detail: 'too short', code: 'too_small' }]],
    ['validated', true, [{ pointer: '#/sku', detail: 'required' }]],
    ['brokenParser', false, [{ pointer: '#', detail: 'The request has a value that is not valid.' }]],
  ] as const)('answers the input rejected by %s', async (path, stack, errorsSent) => {
    const { status, body, errors } = await call(path);

    expect(status).toBe(400);
    expect(body).toEqual(wire(path, invalid(1), { code: 'INVALID_REQUEST', status: 400, errors: errorsSent }, { stack }));
    expect(errors).toHaveLength(1);
    expect(errors[0]?.cause).toBeInstanceOf(Error);
  });

  it('lets a client of the router infer data.problem', () => {
    expectTypeOf<inferRouterError<typeof router>['data']['problem']>().toEqualTypeOf<ITRPCProblem>();
  });

  it('hides why the output was rejected', async () => {
    const { status, body, errors } = await call('badOutput');

    expect(status).toBe(500);
    expect(body).toEqual(wire('badOutput', internal, { code: 'INTERNAL_ERROR', status: 500 }));
    expect((errors[0]?.cause as Error).message).toBe('password is hunter2');
  });

  it.each(['conflict', 'conflictParser'] as const)('keeps the code of a TRPCError thrown on purpose: %s', async (path) => {
    const { status, body, errors } = await call(path);

    expect(status).toBe(409);
    expect(body).toEqual(
      wire(
        path,
        { code: 'CONFLICT', number: -32009, status: 409, message: 'already placed' },
        { code: 'CONFLICT', status: 409 },
      ),
    );
    // tRPC wraps what an input parser throws, also a TRPCError.
    expect(path === 'conflict' ? errors[0] : errors[0]?.cause).toBe(thrown.conflict);
  });

  it.each(['notFound', 'gone', 'teapot', 'invalid', 'foreign', 'unregistered'] as const)(
    'gives the client of the %s exception the error of REST',
    async (path) => {
      const problem = toProblemDetails(thrown[path], { registry });
      const rest = toProblemDetailsError(JSON.parse(JSON.stringify(problem)), problem.status);

      const { status, body } = await call(path);
      const trpc = toProblemDetailsErrorFromTRPC(body, status);

      expect({ ...trpc, message: trpc.message }).toEqual({ ...rest, message: rest.message });
    },
  );
});
