import { describe, expect, it } from 'vitest';

import { FilterFieldRegistry, InvalidUuidException } from '../../src/domain/index.js';
import { CRITERIA_ISSUE_CODE, toProblemDetailsError } from '../../src/presentation/index.js';
import { ErrorStatusRegistry, InvalidRequestException, parseCriteria, toProblemDetails } from '../../src/transport/index.js';

// transport writes problem details and presentation reads them; they cannot import each other,
// so this contract test keeps both sides of ADR-0005 in step, through JSON as over HTTP.
describe('Problem Details contract', () => {
  const registry = new ErrorStatusRegistry();
  const overHttp = (error: unknown) => {
    const problem = toProblemDetails(error, { registry, instance: '/orders' });
    return toProblemDetailsError(JSON.parse(JSON.stringify(problem)), problem.status);
  };

  it('reads back the status, code and detail of an exception', () => {
    expect(overHttp(new InvalidUuidException('value is not a well-formed UUID'))).toMatchObject({
      status: 400,
      code: InvalidUuidException.CODE,
      detail: 'Invalid UUID: value is not a well-formed UUID',
      instance: '/orders',
    });
  });

  it('reads back the failing fields of an invalid request', () => {
    const error = overHttp(
      new InvalidRequestException([
        { pointer: '#/lines/0/sku', detail: 'required' },
        { parameter: 'pageSize', detail: 'must be at most 100' },
        { pointer: '#', detail: 'must be an object' },
      ]),
    );

    expect(error.code).toBe(InvalidRequestException.CODE);
    expect(error.fieldErrors).toEqual({ 'lines.0.sku': ['required'], pageSize: ['must be at most 100'] });
    expect(error.formErrors).toEqual(['must be an object']);
  });

  it('reads back the code of each problem', () => {
    const error = overHttp(new InvalidRequestException([{ pointer: '#/age', detail: 'too big', code: 'too_big' }]));

    expect(error.fieldIssues.age).toEqual([{ pointer: '#/age', detail: 'too big', code: 'too_big' }]);
  });

  it('reads back the code of each problem of a query string', () => {
    let caught: unknown;
    try {
      parseCriteria('filter[colour][eq]=red&page=0', {
        fields: new FilterFieldRegistry({}),
        defaultPageSize: 20,
        maxPageSize: 100,
      });
    } catch (error) {
      caught = error;
    }

    expect(overHttp(caught).fieldIssues).toEqual({
      'filter[colour][eq]': [
        {
          parameter: 'filter[colour][eq]',
          detail: 'Invalid filter field: unknown field "colour"',
          code: CRITERIA_ISSUE_CODE.UNKNOWN_FIELD,
        },
      ],
      page: [
        { parameter: 'page', detail: '"0" is not a positive integer', code: CRITERIA_ISSUE_CODE.NOT_A_POSITIVE_INTEGER },
      ],
    });
  });
});
