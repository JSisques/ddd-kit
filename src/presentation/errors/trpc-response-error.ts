import { statusTitle } from '../../application/errors/status-title.js';
import { isErrorStatus } from './is-error-status.js';
import { toProblemDetailsError, type ProblemDetailsError } from './problem-details-error.js';

type Body = Readonly<Record<string, unknown>>;

const isBody = (value: unknown): value is Body => typeof value === 'object' && value !== null;

/**
 * Reads the parsed JSON body of a tRPC error response and maps it to the `ProblemDetailsError` REST gives.
 * It works on plain parsed JSON, so no `@trpc` package is imported: a caller that has a `TRPCClientError`
 * passes `{ error: error.shape }`.
 *
 * `code`, `status` and the `errors` of an invalid request come from `error.data.problem`, which
 * `trpcErrorFormatter` writes, and `detail` from `error.message`, which the server already hid from 500
 * on. `status` falls back to the response status when it is not an integer in 400-599. A body without a
 * string `error.data.problem.code` (another server, a batch) becomes `UNKNOWN_ERROR` with the response
 * status, exactly like `toProblemDetailsError` does for a body that is not problem details.
 */
export function toProblemDetailsErrorFromTRPC(body: unknown, responseStatus: number): ProblemDetailsError {
  const error = isBody(body) && isBody(body.error) ? body.error : undefined;
  const data = error !== undefined && isBody(error.data) ? error.data : undefined;
  const problem = data !== undefined && isBody(data.problem) ? data.problem : undefined;
  if (error === undefined || problem === undefined || typeof problem.code !== 'string') {
    return toProblemDetailsError(undefined, responseStatus);
  }
  const status = isErrorStatus(problem.status) ? problem.status : responseStatus;
  return toProblemDetailsError(
    { code: problem.code, status, title: statusTitle(status), detail: error.message, errors: problem.errors },
    status,
  );
}
