import { describe, expect, expectTypeOf, it } from 'vitest';

import type { IPagination } from '../../domain/querying/pagination/pagination.js';
import { InvalidRequestException } from '../../application/exceptions/invalid-request.exception.js';
import { toPagination } from './pagination-input.js';

const limits = { defaultPageSize: 25, maxPageSize: 100 };

describe('toPagination', () => {
  it('does not compile without both page size limits', () => {
    type Options = Parameters<typeof toPagination>[1];

    expectTypeOf<{ defaultPageSize: number; maxPageSize: number }>().toExtend<Options>();
    expectTypeOf<{ maxPageSize: number }>().not.toExtend<Options>();
    expectTypeOf<{ defaultPageSize: number }>().not.toExtend<Options>();
    expectTypeOf<undefined>().not.toExtend<Options>();
  });

  it('always gives a page', () => {
    expectTypeOf(toPagination).returns.toEqualTypeOf<IPagination>();
  });

  it('defaults page 1 when only pageSize is given', () => {
    expect(toPagination({ pageSize: 10 }, limits)).toEqual({ page: 1, pageSize: 10 });
  });

  it('passes page and pageSize through', () => {
    expect(toPagination({ page: 2, pageSize: 5 }, limits)).toEqual({ page: 2, pageSize: 5 });
  });

  it.each([0, -3, 1.5])('rejects page %s as not a positive integer', (page) => {
    let caught: unknown;
    try {
      toPagination({ page, pageSize: 10 }, limits);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(InvalidRequestException);
    expect((caught as InvalidRequestException).issues).toEqual([
      { parameter: 'page', detail: `"${page}" is not a positive integer`, code: 'NOT_A_POSITIVE_INTEGER' },
    ]);
  });

  it.each([0, -3, 1.5])('rejects pageSize %s as not a positive integer', (pageSize) => {
    let caught: unknown;
    try {
      toPagination({ pageSize }, limits);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(InvalidRequestException);
    expect((caught as InvalidRequestException).issues).toEqual([
      { parameter: 'pageSize', detail: `"${pageSize}" is not a positive integer`, code: 'NOT_A_POSITIVE_INTEGER' },
    ]);
  });

  it('collects every wrong argument in one exception', () => {
    let caught: unknown;
    try {
      toPagination({ page: 0, pageSize: -1 }, limits);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(InvalidRequestException);
    const exception = caught as InvalidRequestException;
    expect(exception.message).toBe('The request is not valid: 2 problems');
    expect(exception.issues).toEqual([
      { parameter: 'page', detail: '"0" is not a positive integer', code: 'NOT_A_POSITIVE_INTEGER' },
      { parameter: 'pageSize', detail: '"-1" is not a positive integer', code: 'NOT_A_POSITIVE_INTEGER' },
    ]);
  });

  it('defaults page 1 when page is null and only pageSize is given', () => {
    expect(toPagination({ page: null, pageSize: 10 }, limits)).toEqual({ page: 1, pageSize: 10 });
  });

  describe('with page size options', () => {
    const issuesOf = (...args: Parameters<typeof toPagination>): unknown => {
      let caught: unknown;
      try {
        toPagination(...args);
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(InvalidRequestException);
      return (caught as InvalidRequestException).issues;
    };

    it.each([
      { input: {}, expected: { page: 1, pageSize: 25 } },
      { input: { page: null, pageSize: null }, expected: { page: 1, pageSize: 25 } },
      { input: { page: 3 }, expected: { page: 3, pageSize: 25 } },
      { input: { page: 3, pageSize: null }, expected: { page: 3, pageSize: 25 } },
      { input: { pageSize: 5 }, expected: { page: 1, pageSize: 5 } },
    ])('applies the default page size to $input', ({ input, expected }) => {
      expect(toPagination(input, limits)).toEqual(expected);
    });

    it('does not replace an invalid page size with the default', () => {
      expect(issuesOf({ pageSize: 0 }, limits)).toEqual([
        { parameter: 'pageSize', detail: '"0" is not a positive integer', code: 'NOT_A_POSITIVE_INTEGER' },
      ]);
    });

    it('caps the page size', () => {
      expect(toPagination({ pageSize: 100 }, limits)).toEqual({ page: 1, pageSize: 100 });
      expect(issuesOf({ pageSize: 101 }, limits)).toEqual([
        { parameter: 'pageSize', detail: 'must be at most 100', code: 'PAGE_SIZE_ABOVE_LIMIT' },
      ]);
    });

    it('accepts any safe page size when the maximum is Infinity', () => {
      expect(toPagination({ pageSize: Number.MAX_SAFE_INTEGER }, { ...limits, maxPageSize: Infinity })).toEqual({
        page: 1,
        pageSize: Number.MAX_SAFE_INTEGER,
      });
    });

    it('reports a page size over the maximum along with a wrong page', () => {
      expect(issuesOf({ page: 0, pageSize: 500 }, limits)).toEqual([
        { parameter: 'page', detail: '"0" is not a positive integer', code: 'NOT_A_POSITIVE_INTEGER' },
        { parameter: 'pageSize', detail: 'must be at most 100', code: 'PAGE_SIZE_ABOVE_LIMIT' },
      ]);
    });

    it.each([{ ...limits, maxPageSize: Infinity }, limits])('rejects integers too large to be safe, with the options %o', (options) => {
      expect(toPagination({ page: Number.MAX_SAFE_INTEGER, pageSize: 10 }, options)).toEqual({
        page: Number.MAX_SAFE_INTEGER,
        pageSize: 10,
      });
      expect(issuesOf({ page: 2 ** 53, pageSize: 2 ** 53 }, options)).toEqual([
        { parameter: 'page', detail: 'too large', code: 'NUMBER_TOO_LARGE' },
        { parameter: 'pageSize', detail: 'too large', code: 'NUMBER_TOO_LARGE' },
      ]);
    });
  });
});
