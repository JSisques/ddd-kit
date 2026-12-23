import { afterEach, describe, expect, it, vi } from 'vitest';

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
  afterEach(() => {
    vi.useRealTimers();
  });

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

  it.each([
    [undefined, 5_000],
    [{ timeoutMs: 200 }, 200],
  ])('with options %j reports as unhealthy an indicator that has not settled after %i ms, and keeps the others', async (options, limit) => {
    vi.useFakeTimers();
    const hanging: IHealthIndicator = { name: 'queue', check: () => new Promise(() => {}) };
    const aggregator = new HealthAggregator([hanging, new FixedIndicator('database', { status: 'healthy' })], options);
    const settled = vi.fn();

    const pending = aggregator.check().finally(settled);
    await vi.advanceTimersByTimeAsync(limit - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    await expect(pending).resolves.toEqual({
      status: 'unhealthy',
      indicators: { queue: { status: 'unhealthy' }, database: { status: 'healthy' } },
      errors: { queue: new Error(`HealthAggregator: "queue" did not answer within ${limit} ms`) },
    });
  });

  it('aborts the signal of an indicator that exceeds the limit, and not the signal of one that answers in time', async () => {
    vi.useFakeTimers();
    const signals: Record<string, AbortSignal> = {};
    const hanging: IHealthIndicator = {
      name: 'queue',
      check: (signal) => {
        signals['queue'] = signal;
        return new Promise(() => {});
      },
    };
    const answering: IHealthIndicator = {
      name: 'database',
      check: async (signal) => {
        signals['database'] = signal;
        return { status: 'healthy' };
      },
    };

    const pending = new HealthAggregator([hanging, answering], { timeoutMs: 200 }).check();
    await vi.advanceTimersByTimeAsync(199);
    expect(signals['queue']?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const report = await pending;

    expect(signals['queue']?.aborted).toBe(true);
    expect(signals['queue']?.reason).toBe(report.errors?.['queue']);
    expect(signals['database']?.aborted).toBe(false);
  });

  it.each<[string, (resolve: (result: IHealthResult) => void, reject: (error: Error) => void) => void]>([
    ['rejects', (_resolve, reject) => reject(new Error('aborted by the client'))],
    ['resolves', (resolve) => resolve({ status: 'healthy' })],
  ])('reports the timeout error also when the indicator %s because of the abort', async (_case, settle) => {
    vi.useFakeTimers();
    const honoring: IHealthIndicator = {
      name: 'queue',
      check: (signal) =>
        new Promise((resolve, reject) => {
          signal.addEventListener('abort', () => settle(resolve, reject));
        }),
    };

    const pending = new HealthAggregator([honoring], { timeoutMs: 200 }).check();
    await vi.advanceTimersByTimeAsync(200);

    await expect(pending).resolves.toEqual({
      status: 'unhealthy',
      indicators: { queue: { status: 'unhealthy' } },
      errors: { queue: new Error('HealthAggregator: "queue" did not answer within 200 ms') },
    });
  });

  it('leaves no timer behind once every indicator settles', async () => {
    vi.useFakeTimers();
    const throwing: IHealthIndicator = {
      name: 'broken',
      check: () => {
        throw new Error('synchronous failure');
      },
    };

    await new HealthAggregator([throwing, new FixedIndicator('database', { status: 'healthy' })]).check();

    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([0, -1, Number.NaN, 2 ** 31])('rejects a timeoutMs of %d when it is built', (timeoutMs) => {
    expect(() => new HealthAggregator([], { timeoutMs })).toThrow('HealthAggregator requires timeoutMs to be');
  });
});
