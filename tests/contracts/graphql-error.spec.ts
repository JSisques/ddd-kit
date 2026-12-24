import { describe, expect, it } from 'vitest';

import { FilterFieldRegistry } from '../../src/domain/index.js';
import { CRITERIA_ISSUE_CODE, toProblemDetailsErrorFromGraphQL } from '../../src/presentation/index.js';
import { toCriteria, toGraphQLError } from '../../src/transport/graphql/index.js';
import { ErrorStatusRegistry, InvalidRequestException } from '../../src/transport/index.js';

// The graphql subpath writes GraphQL errors and presentation reads them; they cannot import each
// other, so this contract test keeps both sides in step, through JSON as over HTTP.
describe('GraphQL error contract', () => {
  it('reads back which arguments of a request are not valid', () => {
    let caught: unknown;
    try {
      toCriteria(
        { filters: [{ field: 'age', operator: 'like', value: 18 }], pagination: { pageSize: 101 } },
        { fields: new FilterFieldRegistry({ age: ['eq'] }), defaultPageSize: 20, maxPageSize: 100 },
      );
    } catch (error) {
      caught = error;
    }
    const body: unknown = JSON.parse(JSON.stringify({ errors: [toGraphQLError(caught, new ErrorStatusRegistry())] }));
    const error = toProblemDetailsErrorFromGraphQL(body, 200);

    expect(error).toMatchObject({ code: 'INVALID_REQUEST', status: 400, detail: 'The request is not valid: 2 problems' });
    expect(error.fieldErrors).toEqual({
      'filters[0].operator': ['unknown operator "like"'],
      'pagination.pageSize': ['must be at most 100'],
    });
    expect(error.fieldIssues).toEqual({
      'filters[0].operator': [
        { parameter: 'filters[0].operator', detail: 'unknown operator "like"', code: CRITERIA_ISSUE_CODE.UNKNOWN_OPERATOR },
      ],
      'pagination.pageSize': [
        { parameter: 'pagination.pageSize', detail: 'must be at most 100', code: CRITERIA_ISSUE_CODE.PAGE_SIZE_ABOVE_LIMIT },
      ],
    });
  });

  it('reads back the code of each problem', () => {
    const thrown = new InvalidRequestException([{ pointer: '#/age', detail: 'too big', code: 'too_big' }]);
    const body: unknown = JSON.parse(JSON.stringify({ errors: [toGraphQLError(thrown, new ErrorStatusRegistry())] }));

    expect(toProblemDetailsErrorFromGraphQL(body, 200).fieldIssues.age).toEqual([
      { pointer: '#/age', detail: 'too big', code: 'too_big' },
    ]);
  });
});
