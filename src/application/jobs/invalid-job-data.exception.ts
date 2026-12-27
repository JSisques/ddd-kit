import { ApplicationException } from '../exceptions/application.exception.js';
import type { IStandardIssue } from '../validation/standard-schema.js';

/**
 * Thrown by the adapter that runs the jobs when the data it received does not match the contract. It must not
 * retry the job, because the data will not change. `issues` are the ones of the schema.
 */
export class InvalidJobDataException extends ApplicationException<typeof InvalidJobDataException.CODE> {
  static readonly CODE = 'INVALID_JOB_DATA';

  constructor(
    jobName: string,
    readonly issues: readonly IStandardIssue[],
  ) {
    super(InvalidJobDataException.CODE, `The data of the job ${jobName} does not match its contract`);
  }
}
