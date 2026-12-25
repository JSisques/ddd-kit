import { describe, expect, it } from 'vitest';

import { ApplicationException } from '../../application/exceptions/application.exception.js';
import { VersionConflictException } from '../../domain/repositories/version-conflict.exception.js';
import { ErrorStatusRegistry } from '../errors/error-status-registry.js';
import { InvalidRequestException } from '../../application/exceptions/invalid-request.exception.js';
import { toMcpErrorResult } from './mcp-error.js';

class OrderNotFoundException extends ApplicationException<typeof OrderNotFoundException.CODE> {
  static readonly CODE = 'ORDER_NOT_FOUND';

  constructor() {
    super(OrderNotFoundException.CODE, 'Order not found: 42');
  }
}

/** The whole result expected for an error, so nothing extra can slip through. */
function errorResult(code: string, status: number, message: string): unknown {
  return { isError: true, content: [{ type: 'text', text: JSON.stringify({ code, status, message }) }] };
}

describe('toMcpErrorResult', () => {
  it('keeps the code and the message of a kit exception below 500', () => {
    expect(toMcpErrorResult(new VersionConflictException('order-42', 3, 5), new ErrorStatusRegistry())).toEqual(
      errorResult('VERSION_CONFLICT', 409, 'Version conflict on order-42: stored version is 3, the caller has 5'),
    );
  });

  it('keeps the message of a context exception the registry knows', () => {
    const statuses = new ErrorStatusRegistry({ [OrderNotFoundException.CODE]: 404 });
    expect(toMcpErrorResult(new OrderNotFoundException(), statuses)).toEqual(
      errorResult('ORDER_NOT_FOUND', 404, 'Order not found: 42'),
    );
  });

  it('keeps the message at 499 and hides it at 500', () => {
    const at = (status: number) =>
      toMcpErrorResult(new OrderNotFoundException(), new ErrorStatusRegistry({ ORDER_NOT_FOUND: status }));
    expect(at(499)).toEqual(errorResult('ORDER_NOT_FOUND', 499, 'Order not found: 42'));
    expect(at(500)).toEqual(errorResult('ORDER_NOT_FOUND', 500, 'An unexpected error occurred.'));
  });

  it('adds the issues of an invalid request as errors below 500, and nothing from 500 on', () => {
    const issues = [{ pointer: '#/sku', detail: 'must be a string' }, { detail: 'unknown', parameter: 'page' }];
    const at = (status: number) =>
      toMcpErrorResult(new InvalidRequestException(issues), new ErrorStatusRegistry({ INVALID_REQUEST: status }));
    const text = { code: 'INVALID_REQUEST', status: 499, message: 'The request is not valid: 2 problems', errors: issues };
    expect(at(499)).toEqual({ isError: true, content: [{ type: 'text', text: JSON.stringify(text) }] });
    expect(at(500)).toEqual(errorResult('INVALID_REQUEST', 500, 'An unexpected error occurred.'));
  });

  it('hides the message of a kit exception whose code the registry does not know', () => {
    expect(toMcpErrorResult(new OrderNotFoundException(), new ErrorStatusRegistry())).toEqual(
      errorResult('ORDER_NOT_FOUND', 500, 'An unexpected error occurred.'),
    );
  });

  it('maps anything that is not a kit exception to INTERNAL_ERROR and 500', () => {
    for (const thrown of [new Error('boom'), 'boom', null, undefined, {}]) {
      expect(toMcpErrorResult(thrown, new ErrorStatusRegistry())).toEqual(
        errorResult('INTERNAL_ERROR', 500, 'An unexpected error occurred.'),
      );
    }
  });
});
