import { describe, expect, it } from 'vitest';

import { toProblemDetailsError } from './problem-details-error.js';
import { toProblemDetailsErrorFromTRPC } from './trpc-response-error.js';

const body = (problem: unknown, message: unknown = 'No such order') => ({
  error: { message, code: -32004, data: { code: 'NOT_FOUND', httpStatus: 404, problem } },
});

const all = (error: Error) => ({ ...error, message: error.message });

describe('toProblemDetailsErrorFromTRPC', () => {
  it('reads the code, the status and the message', () => {
    expect(all(toProblemDetailsErrorFromTRPC(body({ code: 'ORDER_NOT_FOUND', status: 404 }), 404))).toEqual(
      all(
        toProblemDetailsError(
          { code: 'ORDER_NOT_FOUND', status: 404, title: 'Not Found', detail: 'No such order' },
          404,
        ),
      ),
    );
  });

  it('reads the errors of an invalid request', () => {
    const errors = [{ pointer: '#/items/0/sku', detail: 'required', code: 'too_small' }];
    const error = toProblemDetailsErrorFromTRPC(body({ code: 'INVALID_REQUEST', status: 400, errors }, 'bad'), 207);

    expect(error.issues).toEqual(errors);
    expect(error.fieldErrors).toEqual({ 'items.0.sku': ['required'] });
    expect({ code: error.code, status: error.status, title: error.title, detail: error.detail }).toEqual({
      code: 'INVALID_REQUEST',
      status: 400,
      title: 'Bad Request',
      detail: 'bad',
    });
  });

  it.each([[undefined], [200], [600], ['404']])('falls back to the response status when the status is %s', (status) => {
    const error = toProblemDetailsErrorFromTRPC(body({ code: 'ORDER_NOT_FOUND', status }), 410);

    expect({ status: error.status, title: error.title }).toEqual({ status: 410, title: 'Gone' });
  });

  it('uses the title as detail without a message', () => {
    const error = toProblemDetailsErrorFromTRPC(body({ code: 'TEAPOT', status: 418 }, null), 418);

    expect({ title: error.title, detail: error.detail }).toEqual({ title: 'HTTP 418', detail: 'HTTP 418' });
  });

  it.each([
    ['null', null],
    ['a text', '<html>Bad Gateway</html>'],
    ['a batch', [body({ code: 'ORDER_NOT_FOUND', status: 404 })]],
    ['an error of another server', { error: { message: 'x', code: -32004, data: { code: 'NOT_FOUND' } } }],
    ['a problem without a string code', body({ code: 1, status: 404 })],
    ['a REST body', { code: 'ORDER_NOT_FOUND', status: 404 }],
  ])('gives an unknown error for %s', (_, value) => {
    expect(all(toProblemDetailsErrorFromTRPC(value, 502))).toEqual(all(toProblemDetailsError(undefined, 502)));
  });
});
