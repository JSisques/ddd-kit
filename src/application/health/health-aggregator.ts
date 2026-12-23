import type { HealthStatus, IHealthIndicator, IHealthResult } from './health.js';

/**
 * The combined outcome: the overall `status` plus every indicator result, keyed by its name.
 * `errors` holds what the failed checks threw, keyed the same way. It is for server logs only, since
 * an error message may carry hosts or credentials.
 */
export interface IHealthReport {
  readonly status: HealthStatus;
  readonly indicators: Readonly<Record<string, IHealthResult>>;
  readonly errors?: Readonly<Record<string, unknown>>;
}

/**
 * Runs a set of `IHealthIndicator`s and combines their results into one report ([ADR-0017](../../../docs/decisions/0017-resilience-retries-circuit-breaker-timeout-cache-and-health.md)).
 * The overall status is `'unhealthy'` when any indicator reports `'unhealthy'`, and `'healthy'`
 * otherwise; an empty set is vacuously healthy. An indicator whose `check()` fails is reported as
 * `'unhealthy'`, so one broken dependency cannot hide the state of the others, and what it threw
 * goes to the report `errors`, never to the result `details`.
 */
export class HealthAggregator {
  /** Throws when two indicators share a name: the report is keyed by it, so one would hide the other. */
  constructor(private readonly indicators: readonly IHealthIndicator[]) {
    const names = new Set<string>();
    for (const { name } of indicators) {
      if (names.has(name)) throw new Error(`HealthAggregator: more than one indicator is named "${name}"`);
      names.add(name);
    }
  }

  async check(): Promise<IHealthReport> {
    const errors: [string, unknown][] = [];
    const entries = await Promise.all(
      this.indicators.map(
        async (indicator): Promise<readonly [string, IHealthResult]> => {
          try {
            return [indicator.name, await indicator.check()];
          } catch (error) {
            errors.push([indicator.name, error]);
            return [indicator.name, { status: 'unhealthy' as const }];
          }
        },
      ),
    );

    const indicators: Record<string, IHealthResult> = Object.fromEntries(entries);
    const status: HealthStatus = entries.some(([, result]) => result.status === 'unhealthy')
      ? 'unhealthy'
      : 'healthy';
    return { status, indicators, ...(errors.length === 0 ? {} : { errors: Object.fromEntries(errors) }) };
  }
}