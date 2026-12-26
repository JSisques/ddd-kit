import { TRPCError, type TRPCDefaultErrorShape } from '@trpc/server';
import { describe, expect, it } from 'vitest';

import { ApplicationException } from '../../application/exceptions/application.exception.js';
import { InvalidRequestException } from '../../application/exceptions/invalid-request.exception.js';
import { InvalidStringException } from '../../domain/value-objects/string/invalid-string.exception.js';
import { ErrorStatusRegistry } from '../errors/error-status-registry.js';
import { toTRPCError, trpcErrorFormatter } from './index.js';

const HIDDEN = 'An unexpected error occurred.';
const BAD_INPUT = 'The request has a value that is not valid.';

class SomethingException extends ApplicationException<'SOMETHING'> {
  constructor() {
    super('SOMETHING', 'something happened');
  }
}

const registry = new ErrorStatusRegistry();

const shape: TRPCDefaultErrorShape = {
  message: 'whatever tRPC had',
  code: -32603,
  data: { code: 'INTERNAL_SERVER_ERROR', httpStatus: 500, path: 'order.place', stack: 'the stack' },
};

/** What a caller sees of the mapped error, and the `problem` the client gets. */
const seen = (error: unknown, statuses = registry) => {
  const mapped = toTRPCError(error, statuses);
  const { problem } = trpcErrorFormatter(statuses)({ error: mapped, shape }).data;
  return { code: mapped.code, message: mapped.message, cause: mapped.cause, problem };
};

/** The error tRPC makes of what a procedure throws, or of what an input parser does. */
const wrapped = (cause: unknown, code: 'INTERNAL_SERVER_ERROR' | 'BAD_REQUEST' = 'INTERNAL_SERVER_ERROR') =>
  new TRPCError({ code, cause });

describe('toTRPCError', () => {
  it.each([
    [400, 'BAD_REQUEST'],
    [401, 'UNAUTHORIZED'],
    [402, 'PAYMENT_REQUIRED'],
    [403, 'FORBIDDEN'],
    [404, 'NOT_FOUND'],
    [405, 'METHOD_NOT_SUPPORTED'],
    [409, 'CONFLICT'],
    [410, 'BAD_REQUEST'],
    [415, 'UNSUPPORTED_MEDIA_TYPE'],
    [418, 'BAD_REQUEST'],
    [422, 'UNPROCESSABLE_CONTENT'],
    [429, 'TOO_MANY_REQUESTS'],
  ])('gives a registry status of %i the code %s and keeps the message', (status, code) => {
    const thrown = new SomethingException();

    expect(seen(thrown, new ErrorStatusRegistry({ SOMETHING: status }))).toEqual({
      code,
      message: 'something happened',
      cause: thrown,
      problem: { code: 'SOMETHING', status },
    });
  });

  it.each([
    [500, 'INTERNAL_SERVER_ERROR'],
    [501, 'INTERNAL_SERVER_ERROR'],
    [502, 'INTERNAL_SERVER_ERROR'],
    [503, 'SERVICE_UNAVAILABLE'],
    [504, 'GATEWAY_TIMEOUT'],
    [507, 'INTERNAL_SERVER_ERROR'],
  ])('gives a registry status of %i the code %s and hides the message', (status, code) => {
    const thrown = new SomethingException();

    expect(seen(thrown, new ErrorStatusRegistry({ SOMETHING: status }))).toEqual({
      code,
      message: HIDDEN,
      cause: thrown,
      problem: { code: 'SOMETHING', status },
    });
  });

  it('answers 500 for a code that is not registered', () => {
    const thrown = new SomethingException();

    expect(seen(thrown)).toEqual({
      code: 'INTERNAL_SERVER_ERROR',
      message: HIDDEN,
      cause: thrown,
      problem: { code: 'SOMETHING', status: 500 },
    });
  });

  it('keeps the errors of an invalid request', () => {
    const errors = [{ pointer: '#/sku', detail: 'required' }];
    const thrown = new InvalidRequestException(errors);

    expect(seen(thrown)).toEqual({
      code: 'BAD_REQUEST',
      message: 'The request is not valid: 1 problem',
      cause: thrown,
      problem: { code: 'INVALID_REQUEST', status: 400, errors },
    });
  });

  it('takes the status of an invalid request from the registry', () => {
    const thrown = new InvalidRequestException([{ pointer: '#', detail: 'no' }]);

    expect(seen(thrown, new ErrorStatusRegistry({ INVALID_REQUEST: 422 }))).toEqual({
      code: 'UNPROCESSABLE_CONTENT',
      message: 'The request is not valid: 1 problem',
      cause: thrown,
      problem: { code: 'INVALID_REQUEST', status: 422, errors: [{ pointer: '#', detail: 'no' }] },
    });
  });

  it('hides anything that is not a kit exception', () => {
    const thrown = new Error('password is hunter2');

    expect(seen(thrown)).toEqual({
      code: 'INTERNAL_SERVER_ERROR',
      message: HIDDEN,
      cause: thrown,
      problem: { code: 'INTERNAL_ERROR', status: 500 },
    });
  });

  it.each(['INTERNAL_SERVER_ERROR', 'BAD_REQUEST'] as const)(
    'describes a kit exception that tRPC wrapped as %s by the exception',
    (code) => {
      const thrown = new InvalidStringException('too short');

      expect(seen(wrapped(thrown, code))).toEqual({
        code: 'BAD_REQUEST',
        message: 'Invalid string: too short',
        cause: thrown,
        problem: { code: 'INVALID_STRING', status: 400 },
      });
    },
  );

  it('hides a foreign error that a procedure threw', () => {
    const thrown = new Error('password is hunter2');

    expect(seen(wrapped(thrown))).toEqual({
      code: 'INTERNAL_SERVER_ERROR',
      message: HIDDEN,
      cause: thrown,
      problem: { code: 'INTERNAL_ERROR', status: 500 },
    });
  });

  it('turns the issues of a rejected input into an invalid request', () => {
    const thrown = Object.assign(new Error('rejected'), {
      issues: [
        { message: 'required', path: ['items', { key: 0 }, 'sku'], code: 'too_small' },
        { message: 'no body' },
      ],
    });

    expect(seen(wrapped(thrown, 'BAD_REQUEST'))).toEqual({
      code: 'BAD_REQUEST',
      message: 'The request is not valid: 2 problems',
      cause: thrown,
      problem: {
        code: 'INVALID_REQUEST',
        status: 400,
        errors: [
          { pointer: '#/items/0/sku', detail: 'required', code: 'too_small' },
          { pointer: '#', detail: 'no body' },
        ],
      },
    });
  });

  it.each([
    ['no issues', new Error('password is hunter2')],
    ['an empty list of issues', Object.assign(new Error('password is hunter2'), { issues: [] })],
    ['an issue without message', Object.assign(new Error('password is hunter2'), { issues: [{ path: ['a'] }] })],
    ['an issue with a text as path', Object.assign(new Error('password is hunter2'), { issues: [{ message: 'x', path: 'a' }] })],
  ])('hides the message of an input parser that gave %s', (_, thrown) => {
    expect(seen(wrapped(thrown, 'BAD_REQUEST'))).toEqual({
      code: 'BAD_REQUEST',
      message: 'The request is not valid: 1 problem',
      cause: thrown,
      problem: { code: 'INVALID_REQUEST', status: 400, errors: [{ pointer: '#', detail: BAD_INPUT }] },
    });
  });

  it.each([
    ['CONFLICT', 409, 'CONFLICT'],
    ['BAD_REQUEST', 400, 'BAD_REQUEST'],
    ['PARSE_ERROR', 400, 'PARSE_ERROR'],
  ] as const)('keeps the code %s of a TRPCError thrown on purpose', (code, status, problemCode) => {
    const thrown = new TRPCError({ code, message: 'on purpose', cause: new Error('inner') });

    expect(seen(thrown)).toEqual({
      code,
      message: 'on purpose',
      cause: thrown,
      problem: { code: problemCode, status },
    });
  });

  it('keeps the code of a TRPCError of another code that wraps an error without a message of its own', () => {
    const thrown = new TRPCError({ code: 'NOT_FOUND', cause: new InvalidStringException('x') });

    expect(seen(thrown)).toEqual({
      code: 'NOT_FOUND',
      message: 'Invalid string: x',
      cause: thrown,
      problem: { code: 'NOT_FOUND', status: 404 },
    });
  });

  it.each([
    ['INTERNAL_SERVER_ERROR', 500, 'INTERNAL_ERROR'],
    ['BAD_GATEWAY', 502, 'BAD_GATEWAY'],
  ] as const)('hides the message of a %s thrown on purpose', (code, status, problemCode) => {
    const thrown = new TRPCError({ code, message: 'password is hunter2' });

    expect(seen(thrown)).toEqual({ code, message: HIDDEN, cause: thrown, problem: { code: problemCode, status } });
  });

  it('returns an error it already mapped as it is', () => {
    const mapped = toTRPCError(new SomethingException(), new ErrorStatusRegistry({ SOMETHING: 410 }));

    expect(toTRPCError(mapped, registry)).toBe(mapped);
    expect(mapped).toBeInstanceOf(TRPCError);
  });
});

describe('trpcErrorFormatter', () => {
  const format = trpcErrorFormatter(new ErrorStatusRegistry({ SOMETHING: 410 }));

  it('writes the status of the kit and keeps the stack below 500', () => {
    expect(format({ error: wrapped(new SomethingException()), shape })).toEqual({
      message: 'something happened',
      code: -32600,
      data: {
        code: 'BAD_REQUEST',
        httpStatus: 410,
        path: 'order.place',
        stack: 'the stack',
        problem: { code: 'SOMETHING', status: 410 },
      },
    });
  });

  it('removes the stack from 500 on', () => {
    expect(format({ error: wrapped(new Error('password is hunter2')), shape })).toEqual({
      message: HIDDEN,
      code: -32603,
      data: {
        code: 'INTERNAL_SERVER_ERROR',
        httpStatus: 500,
        path: 'order.place',
        problem: { code: 'INTERNAL_ERROR', status: 500 },
      },
    });
  });
});
