import { ApplicationException } from '../exceptions/application.exception.js';

/**
 * Thrown by an `IJobPublisher` when it cannot confirm that the queue has the job, usually because of an
 * outage. The failure of the adapter goes in `cause`.
 */
export class JobNotPublishedException extends ApplicationException<typeof JobNotPublishedException.CODE> {
  static readonly CODE = 'JOB_NOT_PUBLISHED';

  constructor(jobName: string, cause?: unknown) {
    super(JobNotPublishedException.CODE, `Job not published: ${jobName}`, { cause });
  }
}
