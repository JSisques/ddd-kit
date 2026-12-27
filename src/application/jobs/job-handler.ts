/** What a delivery of a job gives to its handler. */
export interface IJobRun<TData = unknown> {
  /** A UUID, the same each time the job is delivered. */
  readonly id: string;
  readonly data: TData;
}

/**
 * Runs a job. It may run more than once for the same `id`. The adapter checks the data against the contract
 * before, so `run` never gets data that does not match it.
 */
export interface IJobHandler<TData = unknown> {
  run(job: IJobRun<TData>): Promise<void>;
}
