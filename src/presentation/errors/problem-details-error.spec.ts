import { describe, expect, it } from 'vitest';

import { ProblemDetailsError, toProblemDetailsError } from './problem-details-error.js';

describe('toProblemDetailsError', () => {
  it('reads an RFC 9457 body with its code', () => {
    const error = toProblemDetailsError(
      {
        type: 'about:blank',
        title: 'Not Found',
        status: 404,
        detail: 'Order not found: 42',
        instance: '/orders/42',
        code: 'ORDER_NOT_FOUND',
      },
      404,
    );

    expect(error).toBeInstanceOf(ProblemDetailsError);
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({
      name: 'ProblemDetailsError',
      message: 'Order not found: 42',
      type: 'about:blank',
      title: 'Not Found',
      status: 404,
      detail: 'Order not found: 42',
      instance: '/orders/42',
      code: 'ORDER_NOT_FOUND',
      fieldErrors: {},
      formErrors: [],
    });
  });

  it('groups the errors of an invalid request by field, for forms', () => {
    const error = toProblemDetailsError(
      {
        type: 'about:blank',
        title: 'Bad Request',
        status: 400,
        detail: 'The request is not valid: 5 problems',
        code: 'INVALID_REQUEST',
        errors: [
          { pointer: '#/age', detail: 'must be a positive integer' },
          { pointer: '#/age', detail: 'must be below 150' },
          { pointer: '#/items/0/sku', detail: 'required' },
          { pointer: '#/a~1b%20c', detail: 'escaped' },
          { pointer: '#', detail: 'must be an object' },
          { parameter: 'sort', detail: 'unknown field "colour"' },
        ],
      },
      400,
    );

    expect(error.fieldErrors).toEqual({
      age: ['must be a positive integer', 'must be below 150'],
      'items.0.sku': ['required'],
      'a/b c': ['escaped'],
      sort: ['unknown field "colour"'],
    });
    expect(error.formErrors).toEqual(['must be an object']);
    expect(error.issues).toHaveLength(6);
  });

  it.each([null, 'Bad Gateway', { message: 'nope' }, { status: 'x', code: 1 }])(
    'describes a body that is not problem details as UNKNOWN_ERROR with the response status',
    (body) => {
      expect(toProblemDetailsError(body, 502)).toMatchObject({
        type: 'about:blank',
        status: 502,
        code: 'UNKNOWN_ERROR',
        title: 'Unexpected response',
        detail: 'The server answered with an unexpected response.',
        fieldErrors: {},
        formErrors: [],
      });
    },
  );

  it.each([200, 0, 399, 600, 404.5, Number.NaN])('ignores the status %s of the body, which is not an error status', (status) => {
    expect(toProblemDetailsError({ code: 'X', status }, 500)).toMatchObject({ code: 'X', status: 500 });
  });

  it.each([400, 599])('takes the error status %s of the body over the one of the response', (status) => {
    expect(toProblemDetailsError({ code: 'X', status }, 502).status).toBe(status);
  });

  it('ignores malformed entries in errors', () => {
    const error = toProblemDetailsError(
      { status: 400, code: 'INVALID_REQUEST', errors: [{ pointer: '#/a' }, 'x', { detail: 'no target' }] },
      400,
    );

    expect(error.fieldErrors).toEqual({});
    expect(error.formErrors).toEqual(['no target']);
  });

  it('groups whole issues by field, so a client can read the code of each one', () => {
    const tooBig = { pointer: '#/age', detail: 'must be below 150', code: 'too_big' };
    const withoutCode = { pointer: '#/age', detail: 'must be an integer' };
    const wholeBody = { pointer: '#', detail: 'must be an object', code: 'invalid_type' };
    const error = toProblemDetailsError(
      { status: 400, code: 'INVALID_REQUEST', errors: [tooBig, withoutCode, wholeBody] },
      400,
    );

    expect(Object.entries(error.fieldIssues)).toStrictEqual([['age', [tooBig, withoutCode]]]);
    expect(error.formIssues).toStrictEqual([wholeBody]);
    expect(error.fieldErrors.age).toEqual(['must be below 150', 'must be an integer']);
    expect(error.formErrors).toEqual(['must be an object']);
  });

  it('ignores the code of a problem when it is not a string', () => {
    const error = toProblemDetailsError(
      { status: 400, code: 'INVALID_REQUEST', errors: [{ pointer: '#/age', detail: 'bad', code: 42 }] },
      400,
    );

    expect(error.issues).toStrictEqual([{ pointer: '#/age', detail: 'bad' }]);
  });

  it('groups fields named like members of an object', () => {
    const error = toProblemDetailsError(
      {
        status: 400,
        code: 'INVALID_REQUEST',
        errors: ['constructor', 'toString', '__proto__'].map((name) => ({ detail: 'bad', pointer: `#/${name}` })),
      },
      400,
    );

    expect(Object.entries(error.fieldErrors)).toEqual([
      ['constructor', ['bad']],
      ['toString', ['bad']],
      ['__proto__', ['bad']],
    ]);
  });

  it('has no errors for a field nobody reported, whatever its name', () => {
    const error = toProblemDetailsError({ status: 400, code: 'INVALID_REQUEST' }, 400);

    expect(error.fieldErrors['constructor']).toBeUndefined();
    expect(error.fieldErrors['__proto__']).toBeUndefined();
  });

  it.each([
    ['#/100%', '100%'],
    ['#/order/%E0%A4%A/sku', 'order.%E0%A4%A.sku'],
  ])('keeps the raw text of a pointer that cannot be decoded: %s', (pointer, field) => {
    const error = toProblemDetailsError({ status: 400, code: 'INVALID_REQUEST', errors: [{ detail: 'bad', pointer }] }, 400);

    expect(error).toBeInstanceOf(ProblemDetailsError);
    expect(Object.entries(error.fieldErrors)).toEqual([[field, ['bad']]]);
  });
});
