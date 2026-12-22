import { describe, expect, it } from 'vitest';

import { CircuitOpenException, TimeoutException } from '../../src/infrastructure/index.js';
import { ErrorStatusRegistry, toProblemDetails } from '../../src/transport/index.js';

// infrastructure raises these exceptions and transport registers their codes; transport cannot import
// infrastructure, so this contract test keeps the codes in step.
describe('Resilience statuses contract', () => {
  it.each([
    { error: new TimeoutException(), status: 504, title: 'Gateway Timeout' },
    { error: new CircuitOpenException(), status: 503, title: 'Service Unavailable' },
  ])('answers $status to $error.name, with its detail hidden', ({ error, status, title }) => {
    expect(toProblemDetails(error, { registry: new ErrorStatusRegistry() })).toEqual({
      type: 'about:blank',
      title,
      status,
      detail: 'An unexpected error occurred.',
      code: error.code,
    });
  });
});
