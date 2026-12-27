import { describe, expect, it } from 'vitest';

import { InvalidJobDataException } from './invalid-job-data.exception.js';
import { JobNotPublishedException } from './job-not-published.exception.js';

describe('JobNotPublishedException', () => {
  it('carries its code, the name of the job and the failure of the adapter', () => {
    const cause = new Error('connection refused');

    const error = new JobNotPublishedException('SEND_INVOICE', cause);

    expect(error.code).toBe('JOB_NOT_PUBLISHED');
    expect(error.message).toBe('Job not published: SEND_INVOICE');
    expect(error.cause).toBe(cause);
  });
});

describe('InvalidJobDataException', () => {
  it('carries its code, the name of the job and the issues of the schema', () => {
    const issues = [{ message: 'Required', path: ['orderId'] }];

    const error = new InvalidJobDataException('SEND_INVOICE', issues);

    expect(error.code).toBe('INVALID_JOB_DATA');
    expect(error.message).toBe('The data of the job SEND_INVOICE does not match its contract');
    expect(error.issues).toEqual(issues);
  });
});
