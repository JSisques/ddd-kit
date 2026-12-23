import { describe, expect, it } from 'vitest';

import { HealthAggregator, type IHealthReport } from '../../application/health/health-aggregator.js';
import type { IHealthResult } from '../../application/health/health.js';
import { toLivenessResponse, toReadinessResponse } from './health-response.js';

const HEALTHY_RESULT: IHealthResult = { status: 'healthy' };

const DATABASE_REPORT: IHealthReport = {
  status: 'unhealthy',
  indicators: {
    database: { status: 'unhealthy', details: { error: 'connection refused' } },
    cache: HEALTHY_RESULT,
  },
};

const HEALTHY_REPORT: IHealthReport = {
  status: 'healthy',
  indicators: { database: HEALTHY_RESULT },
};

const EMPTY_REPORT: IHealthReport = { status: 'healthy', indicators: {} };

describe('toLivenessResponse', () => {
  it('answers 200 with the status only when the report is healthy', () => {
    const response = toLivenessResponse(HEALTHY_REPORT);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'healthy' });
    expect(Object.keys(response.body)).toEqual(['status']);
  });

  it('answers 503 with the status only when the report is unhealthy', () => {
    const response = toLivenessResponse(DATABASE_REPORT);
    expect(response.status).toBe(503);
    expect(response.body).toEqual({ status: 'unhealthy' });
    expect(Object.keys(response.body)).toEqual(['status']);
  });

  it('answers 200 when the indicator set is empty', () => {
    const response = toLivenessResponse(EMPTY_REPORT);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'healthy' });
  });
});

describe('toReadinessResponse', () => {
  it('answers 200 with the status and the indicator results when the report is healthy', () => {
    const response = toReadinessResponse(HEALTHY_REPORT);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'healthy', indicators: { database: HEALTHY_RESULT } });
  });

  it('answers 503 when any indicator is unhealthy, keeping every indicator result', () => {
    const response = toReadinessResponse(DATABASE_REPORT);
    expect(response.status).toBe(503);
    expect(response.body).toEqual({ status: 'unhealthy', indicators: DATABASE_REPORT.indicators });
    expect(response.body.indicators.database?.details).toEqual({ error: 'connection refused' });
  });

  it('answers 200 with an empty indicator set when the report is empty', () => {
    const response = toReadinessResponse(EMPTY_REPORT);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'healthy', indicators: {} });
  });
});

describe('health response mapping does not mutate the report', () => {
  it('leaves the input report untouched', () => {
    const before = structuredClone(DATABASE_REPORT);
    toLivenessResponse(DATABASE_REPORT);
    toReadinessResponse(DATABASE_REPORT);
    expect(DATABASE_REPORT).toEqual(before);
  });
});

describe('toReadinessResponse and thrown errors', () => {
  const secret = 'connect failed postgres://user:password@host/db';

  it('never sends the message of an error an indicator threw, keeping it in the report for the server', async () => {
    const report = await new HealthAggregator([
      {
        name: 'db',
        check: async () => {
          throw new Error(secret);
        },
      },
    ]).check();

    const response = toReadinessResponse(report);

    expect(response).toEqual({ status: 503, body: { status: 'unhealthy', indicators: { db: { status: 'unhealthy' } } } });
    expect(JSON.stringify(response)).not.toContain('password');
    expect((report.errors?.['db'] as Error).message).toBe(secret);
  });

  it('sends only the status and the details of each result', () => {
    const report = {
      status: 'unhealthy' as const,
      indicators: { db: { status: 'unhealthy' as const, details: { latencyMs: 3 }, cause: secret } },
      errors: { db: new Error(secret) },
      extra: secret,
    };

    expect(toReadinessResponse(report).body).toEqual({
      status: 'unhealthy',
      indicators: { db: { status: 'unhealthy', details: { latencyMs: 3 } } },
    });
  });
});
