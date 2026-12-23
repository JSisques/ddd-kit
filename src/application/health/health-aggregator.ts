import type { HealthStatus, IHealthIndicator, IHealthResult } from './health.js';

/**
 * The combined outcome: the overall `status` plus every indicator result, keyed by its name.
 * `errors` holds what the failed checks threw, or a `TypeError` for a check that returned no valid
 * result, keyed the same way. It is for server logs only, since an error message may carry hosts or
 * credentials.
 */
export interface IHealthReport {
  readonly status: HealthStatus;
  readonly indicators: Readonly<Record<string, IHealthResult>>;
  readonly errors?: Readonly<Record<string, unknown>>;
}

function isHealthResult(value: unknown): value is IHealthResult {
  if (typeof value !== 'object' || value === null) return false;
  const { status } = value as Partial<IHealthResult>;
  return status === 'healthy' || status === 'unhealthy';
}

/**
 * Runs a set of `IHealthIndicator`s and combines their results into one report ([ADR-0017](../../../docs/decisions/0017-resilience-retries-circuit-breaker-timeout-cache-and-health.md)).
 * The overall status is `'unhealthy'` when any indicator reports `'unhealthy'`, and `'healthy'`
 * otherwise; an empty set is vacuously healthy. An indicator whose `check()` fails, or resolves
 * something that is not an `IHealthResult`, is reported as `'unhealthy'`, so one broken dependency
 * cannot hide the state of the others, and the error goes to the report `errors`, never to the result
 * `details`.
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
            const result: unknown = await indicator.check();
            if (!isHealthResult(result)) {
              throw new TypeError(`HealthAggregator: "${indicator.name}" did not return a health result`);
            }
            return [indicator.name, result];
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