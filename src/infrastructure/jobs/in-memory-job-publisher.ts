import type { IJobContract } from '../../application/jobs/job-contract.js';
import { JobNotPublishedException } from '../../application/jobs/job-not-published.exception.js';
import type { IJobPublisher } from '../../application/jobs/job-publisher.js';
import type { IStandardSchemaV1, StandardOutput } from '../../application/validation/standard-schema.js';

/** A job as `InMemoryJobPublisher` recorded it. */
export interface IPublishedJob {
  readonly queue: string;
  readonly name: string;
  readonly id: string;
  readonly data: unknown;
}

/**
 * In-memory `IJobPublisher` for the tests of an application: records every job instead of sending it to a
 * queue. No handler runs, and the data is not checked against the schema.
 */
export class InMemoryJobPublisher implements IJobPublisher {
  private readonly records: IPublishedJob[] = [];
  private failure: { readonly cause: unknown } | undefined;

  async publish<TSchema extends IStandardSchemaV1>(
    { queue, name }: IJobContract<TSchema>,
    { id, data }: { readonly id: string; readonly data: StandardOutput<TSchema> },
  ): Promise<void> {
    if (this.failure !== undefined) throw new JobNotPublishedException(name, this.failure.cause);
    this.records.push({ queue, name, id, data });
  }

  /** From now on every `publish` rejects with a `JobNotPublishedException` with this `cause`, and records nothing. */
  failWith(cause: unknown): void {
    this.failure = { cause };
  }

  /** Snapshot of the recorded jobs, in publish order; later ones do not change it. */
  get published(): readonly IPublishedJob[] {
    return [...this.records];
  }
}
