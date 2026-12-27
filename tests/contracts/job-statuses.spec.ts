import { describe, expect, it } from 'vitest';

import { JobNotPublishedException } from '../../src/application/index.js';
import { ErrorStatusRegistry, toProblemDetails } from '../../src/transport/index.js';

describe('Job statuses contract', () => {
  it('answers 503 to a job that was not published, with its detail hidden', () => {
    const error = new JobNotPublishedException('SEND_INVOICE', new Error('connection refused'));

    expect(toProblemDetails(error, { registry: new ErrorStatusRegistry() })).toEqual({
      type: 'about:blank',
      title: 'Service Unavailable',
      status: 503,
      detail: 'An unexpected error occurred.',
      code: 'JOB_NOT_PUBLISHED',
    });
  });
});
