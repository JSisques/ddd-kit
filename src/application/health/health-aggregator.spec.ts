import { describe, expect, it } from 'vitest';

import type { IHealthIndicator, IHealthResult } from './health.js';
import { HealthAggregator } from './health-aggregator.js';

class FixedIndicator implements IHealthIndicator {
  checkCount = 0;

  constructor(
    readonly name: string,
    private readonly result: IHealthResult | Error,
  ) {}

  async check(): Promise<IHealthResult> {
    this.checkCount += 1;
    if (this.result instanceof Error) throw this.result;
    return this.result;
  }
}

describe('HealthAggregator', () => {
  it('combines all-healthy indicators into an overall healthy report, keeping every result and its details', async () => {
    const aggregator = new HealthAggregator([
      new FixedIndicator('database', { status: 'healthy', details: { latencyMs: 3 } }),
      new FixedIndicator('queue', { status: 'healthy' }),
    ]);

    await expect(aggregator.check()).resolves.toEqual({
      status: 'healthy',
      indicators: {
        database: { status: 'healthy', details: { latencyMs: 3 } },
        queue: { status: 'healthy' },
      },
    });
  });

  it('reports an overall unhealthy status when any indicator is unhealthy, preserving every result', async () => {
    const aggregator = new HealthAggregator([
      new FixedIndicator('database', { status: 'healthy' }),
      new FixedIndicator('queue', { status: 'unhealthy', details: { error: 'connection refused' } }),
    ]);

    const report = await aggregator.check();

    expect(report.status).toBe('unhealthy');
    expect(report.indicators).toEqual({
      database: { status: 'healthy' },
      queue: { status: 'unhealthy', details: { error: 'connection refused' } },
    });
  });

  it('runs every indicator even when one fails, and reports the failing one as unhealthy keeping its error outside the results', async () => {
    const healthy = new FixedIndicator('database', { status: 'healthy' });
    const thrown = new Error('connection refused');
    const failing = new FixedIndicator('queue', thrown);
    const aggregator = new HealthAggregator([failing, healthy]);

    const report = await aggregator.check();

    expect(failing.checkCount).toBe(1);
    expect(healthy.checkCount).toBe(1);
    expect(report.status).toBe('unhealthy');
    expect(report.indicators).toEqual({
      queue: { status: 'unhealthy' },
      database: { status: 'healthy' },
    });
    expect(report.errors).toEqual({ queue: thrown });
    expect(report.errors?.['queue']).toBe(thrown);
  });

  it('reports an empty set of indicators as healthy', async () => {
    const aggregator = new HealthAggregator([]);

    await expect(aggregator.check()).resolves.toEqual({ status: 'healthy', indicators: {} });
  });

  it('rejects two indicators with the same name when it is built', () => {
    expect(
      () =>
        new HealthAggregator([
          new FixedIndicator('db', { status: 'unhealthy' }),
          new FixedIndicator('queue', { status: 'healthy' }),
          new FixedIndicator('db', { status: 'healthy' }),
        ]),
    ).toThrow('HealthAggregator: more than one indicator is named "db"');
  });

  it.each([undefined, null, 'healthy', {}, { status: 'ok' }])(
    'reports as unhealthy an indicator that resolves %j, which is not a result, and keeps the others',
    async (invalid) => {
      const aggregator = new HealthAggregator([
        new FixedIndicator('queue', invalid as unknown as IHealthResult),
        new FixedIndicator('database', { status: 'healthy' }),
      ]);

      const report = await aggregator.check();

      expect(report.status).toBe('unhealthy');
      expect(report.indicators).toEqual({ queue: { status: 'unhealthy' }, database: { status: 'healthy' } });
      expect(report.errors).toEqual({ queue: new TypeError('HealthAggregator: "queue" did not return a health result') });
    },
  );
});
