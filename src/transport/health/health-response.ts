import type { IHealthReport } from '../../application/health/health-aggregator.js';
import type { HealthStatus, IHealthResult } from '../../application/health/health.js';
import { HEALTHY_STATUS } from './healthy-status.constants.js';
import { UNHEALTHY_STATUS } from './unhealthy-status.constants.js';

/** Liveness body: the overall `status` only, without any indicator detail. */
export interface ILivenessBody {
  readonly status: HealthStatus;
}

/** Readiness body: the overall `status` plus every indicator result, keyed by its name. */
export interface IReadinessBody {
  readonly status: HealthStatus;
  readonly indicators: Readonly<Record<string, IHealthResult>>;
}

/** A liveness response: the HTTP `status` to answer with and the body to send. */
export interface ILivenessResponse {
  readonly status: number;
  readonly body: ILivenessBody;
}

/** A readiness response: the HTTP `status` to answer with and the body to send. */
export interface IReadinessResponse {
  readonly status: number;
  readonly body: IReadinessBody;
}

function statusOf(report: IHealthReport): number {
  return report.status === 'healthy' ? HEALTHY_STATUS : UNHEALTHY_STATUS;
}

/**
 * Turns a health report ([ADR-0020](../../../docs/decisions/0020-transport-and-presentation-edges.md))
 * into a liveness response: HTTP 200 when the report is `'healthy'`, 503 when it is `'unhealthy'`.
 * The body carries the overall `status` only, so liveness never leaks indicator details. The report
 * is read, never mutated.
 *
 * Give it the report of its own `HealthAggregator`, only with indicators of the process itself, never
 * the report of readiness. An orchestrator such as Kubernetes restarts what fails its liveness probe, so
 * with an external dependency in the report an outage of the database would restart every instance.
 */
export function toLivenessResponse(report: IHealthReport): ILivenessResponse {
  return { status: statusOf(report), body: { status: report.status } };
}

/**
 * Turns a health report ([ADR-0020](../../../docs/decisions/0020-transport-and-presentation-edges.md))
 * into a readiness response: HTTP 200 when the report is `'healthy'`, 503 when it is `'unhealthy'`.
 * The body carries the overall `status` plus the `status` and `details` of each indicator, so
 * readiness explains what is not ready. Nothing else of the report is sent, such as its `errors`.
 * The report is read, never mutated. External dependencies belong here: an instance that is not ready
 * stops receiving traffic and is not restarted.
 */
export function toReadinessResponse(report: IHealthReport): IReadinessResponse {
  const indicators: Record<string, IHealthResult> = Object.fromEntries(
    Object.entries(report.indicators).map(([name, { status, details }]) => [
      name,
      details === undefined ? { status } : { status, details },
    ]),
  );
  return { status: statusOf(report), body: { status: report.status, indicators } };
}