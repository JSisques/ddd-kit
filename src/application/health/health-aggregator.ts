import { assertTimerDelay } from '../clock/assert-timer-delay.js';
import type { HealthStatus, IHealthIndicator, IHealthResult } from './health.js';

/**
 * The combined outcome: the overall `status` plus every indicator result, keyed by its name.
 * `errors` holds what the failed checks threw, or the aggregator's own error for a check that returned
 * no valid result or did not answer in time, keyed the same way. It is for server logs only, since an
 * error message may carry hosts or credentials.
 */
export interface IHealthReport {
  readonly status: HealthStatus;
  readonly indicators: Readonly<Record<string, IHealthResult>>;
  readonly errors?: Readonly<Record<string, unknown>>;
}

/** Options that configure a {@link HealthAggregator}. */
export interface IHealthAggregatorOptions {
  /** Time in milliseconds each indicator has to answer. Must be a number > 0 and <= 2147483647, the longest delay a timer can hold. Defaults to 5000. */
  readonly timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 5_000;

function isHealthResult(value: unknown): value is IHealthResult {
  if (typeof value !== 'object' || value === null) return false;
  const { status } = value as Partial<IHealthResult>;
  return status === 'healthy' || status === 'unhealthy';
}

/**
 * Runs a set of `IHealthIndicator`s and combines their results into one report ([ADR-0017](../../../docs/decisions/0017-resilience-retries-circuit-breaker-timeout-cache-and-health.md)).
 * The overall status is `'unhealthy'` when any indicator reports `'unhealthy'`, and `'healthy'`
 * otherwise; an empty set is vacuously healthy. An indicator whose `check()` fails, resolves
 * something that is not an `IHealthResult` or does not settle within `timeoutMs` is reported as
 * `'unhealthy'`, so one broken dependency cannot hide the state of the others, and the error goes to
 * the report `errors`, never to the result `details`. Each check receives its own `AbortSignal`, which
 * aborts when `timeoutMs` passes. The kit cannot stop the call itself: the indicator has to honor the signal.
 */
export class HealthAggregator {
  private readonly timeoutMs: number;

  /**
   * Throws when two indicators share a name: the report is keyed by it, so one would hide the other.
   * Also throws when a timer cannot hold `timeoutMs`.
   */
  constructor(
    private readonly indicators: readonly IHealthIndicator[],
    { timeoutMs = DEFAULT_TIMEOUT_MS }: IHealthAggregatorOptions = {},
  ) {
    if (typeof timeoutMs !== 'number' || !(timeoutMs > 0)) {
      throw new Error('HealthAggregator requires timeoutMs to be a number > 0');
    }
    assertTimerDelay('HealthAggregator requires timeoutMs', timeoutMs);
    this.timeoutMs = timeoutMs;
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
            const result = await this.answerOf(indicator);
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

  /** What `indicator.check()` resolves, or a rejection once the time limit passes, which also aborts the signal of the check. */
  private async answerOf(indicator: IHealthIndicator): Promise<unknown> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        const timeoutError = new Error(`HealthAggregator: "${indicator.name}" did not answer within ${this.timeoutMs} ms`);
        // Reject before aborting: a check that settles because of the abort must not win the race.
        reject(timeoutError);
        controller.abort(timeoutError);
      }, this.timeoutMs);
    });
    try {
      return await Promise.race([indicator.check(controller.signal), limit]);
    } finally {
      clearTimeout(timer);
    }
  }
}
