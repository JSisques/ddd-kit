import type { IStandardSchemaV1, StandardOutput } from '../validation/standard-schema.js';
import type { IJobContract } from './job-contract.js';

/**
 * Port that asks a worker for a job: an order for one worker, not a fact for every subscriber
 * ([ADR-0037](../../../docs/decisions/0037-a-job-is-an-order-for-one-worker.md)).
 */
export interface IJobPublisher {
  /**
   * Resolves once the queue has the job. Rejects with `JobNotPublishedException` when it cannot confirm it:
   * the job may have arrived anyway, so ask again with the same `id`, a UUID.
   */
  publish<TSchema extends IStandardSchemaV1>(
    contract: IJobContract<TSchema>,
    job: { readonly id: string; readonly data: StandardOutput<TSchema> },
  ): Promise<void>;
}
