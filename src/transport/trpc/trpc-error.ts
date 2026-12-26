import { TRPCError, type TRPCDefaultErrorData, type TRPCDefaultErrorShape } from '@trpc/server';
import { getHTTPStatusCodeFromError } from '@trpc/server/http';
import { TRPC_ERROR_CODES_BY_KEY, type TRPC_ERROR_CODE_KEY } from '@trpc/server/rpc';
import { ApplicationException } from '../../application/exceptions/application.exception.js';
import { InvalidRequestException, type IRequestIssue } from '../../application/exceptions/invalid-request.exception.js';
import type { IStandardIssue } from '../../application/validation/standard-schema.js';
import { DomainException } from '../../domain/value-objects/domain.exception.js';
import type { ErrorStatusRegistry } from '../errors/error-status-registry.js';
import { INTERNAL_ERROR_CODE } from '../errors/internal-error-code.constants.js';
import { toProblemDetails } from '../errors/problem-details.js';
import { toRequestIssue } from '../validation/to-request-issue.js';

const BAD_INPUT_DETAIL = 'The request has a value that is not valid.';

/** What a client gets of an error, in `data.problem`: the kit code and status, and the `errors` of an invalid request. */
export interface ITRPCProblem {
  readonly code: string;
  readonly status: number;
  readonly errors?: readonly IRequestIssue[];
}

/** The error shape `trpcErrorFormatter` answers: the one of tRPC with `data.problem`. */
export interface ITRPCErrorShape extends TRPCDefaultErrorShape {
  data: TRPCDefaultErrorData & { problem: ITRPCProblem };
}

/** A `TRPCError` the kit mapped: it keeps the kit code and status, which the codes of tRPC cannot say. */
class MappedTRPCError extends TRPCError {
  readonly problem: ITRPCProblem;

  constructor(code: TRPC_ERROR_CODE_KEY, message: string, cause: unknown, problem: ITRPCProblem) {
    super({ code, message, cause });
    this.problem = problem;
  }
}

// Read from the installed tRPC, as older 11.x lack some codes. PARSE_ERROR is left out: 400 is BAD_REQUEST.
const CODES_BY_STATUS: ReadonlyMap<number, TRPC_ERROR_CODE_KEY> = new Map(
  (Object.keys(TRPC_ERROR_CODES_BY_KEY) as TRPC_ERROR_CODE_KEY[])
    .filter((code) => code !== 'PARSE_ERROR')
    .map((code) => [getHTTPStatusCodeFromError(new TRPCError({ code })), code]),
);

const codeOfStatus = (status: number): TRPC_ERROR_CODE_KEY => {
  if (status < 500) return CODES_BY_STATUS.get(status) ?? 'BAD_REQUEST';
  if (status === 503) return 'SERVICE_UNAVAILABLE';
  return status === 504 ? 'GATEWAY_TIMEOUT' : 'INTERNAL_SERVER_ERROR';
};

/** Describes `source` as `toProblemDetails` does, keeping `cause` for the server. */
const describe = (source: unknown, registry: ErrorStatusRegistry, cause: unknown = source): MappedTRPCError => {
  const { code, status, detail, errors } = toProblemDetails(source, { registry });
  const problem = { code, status, ...(errors === undefined ? {} : { errors }) };
  return new MappedTRPCError(codeOfStatus(status), detail, cause, problem);
};

/** A `TRPCError` thrown on purpose, or raised by tRPC with a message of its own: it keeps its code. */
const keep = (error: TRPCError, registry: ErrorStatusRegistry): MappedTRPCError => {
  const status = getHTTPStatusCodeFromError(error);
  const code = error.code === 'INTERNAL_SERVER_ERROR' ? INTERNAL_ERROR_CODE : error.code;
  // A TRPCError is not a kit exception, so `toProblemDetails` gives the hidden detail.
  const message = status < 500 ? error.message : toProblemDetails(error, { registry }).detail;
  return new MappedTRPCError(error.code, message, error, { code, status });
};

const isStandardIssue = (value: unknown): value is IStandardIssue => {
  if (typeof value !== 'object' || value === null) return false;
  const { message, path } = value as { message?: unknown; path?: unknown };
  return typeof message === 'string' && (path === undefined || Array.isArray(path));
};

/** The issues a schema rejected the input with. Without them the thrown message is hidden: it may hold internals. */
const inputIssues = (cause: unknown): readonly IRequestIssue[] => {
  const { issues } = cause as { issues?: unknown };
  return Array.isArray(issues) && issues.length > 0 && issues.every(isStandardIssue)
    ? issues.map((issue) => toRequestIssue(issue))
    : [{ pointer: '#', detail: BAD_INPUT_DETAIL }];
};

const map = (error: unknown, registry: ErrorStatusRegistry): MappedTRPCError => {
  if (error instanceof MappedTRPCError) return error;
  if (!(error instanceof TRPCError)) return describe(error, registry);
  // tRPC wraps what a procedure or an input parser threw, with the message of the thrown error.
  const { code, cause, message } = error;
  const wraps = (code === 'INTERNAL_SERVER_ERROR' || code === 'BAD_REQUEST') && message === cause?.message;
  if (!wraps) return keep(error, registry);
  if (cause instanceof TRPCError) return map(cause, registry);
  const known = cause instanceof DomainException || cause instanceof ApplicationException;
  if (code === 'BAD_REQUEST' && !known) return describe(new InvalidRequestException(inputIssues(cause)), registry, cause);
  return describe(cause, registry);
};

/**
 * Maps anything thrown to a `TRPCError`, the tRPC counterpart of `toProblemDetails`: the status comes from the
 * `ErrorStatusRegistry` and gives the tRPC code, and from 500 on the message is generic so internals do not leak.
 * The result keeps what it was mapped from as `cause`, for server-side logging.
 *
 * tRPC wraps what a procedure or an input parser throws, so such an error is mapped by the error it wraps. An
 * input a schema rejects is an `INVALID_REQUEST` with one problem per issue, as with `validateInput`. Any other
 * `TRPCError` keeps its code, and an error already mapped is returned as it is.
 *
 * `trpcErrorFormatter` calls it, so a procedure only has to throw: this is for code that needs the mapped error
 * itself, such as a middleware.
 */
export function toTRPCError(error: unknown, registry: ErrorStatusRegistry): TRPCError {
  return map(error, registry);
}

/**
 * The `errorFormatter` of `initTRPC.create`. It answers the error `toTRPCError` gives, with the HTTP status of the
 * kit and `data.problem`, which `toProblemDetailsErrorFromTRPC` reads. It removes the stack tRPC adds
 * in development from 500 on, and when the message of the error is not the one that is sent.
 */
export function trpcErrorFormatter(
  registry: ErrorStatusRegistry,
): (options: { readonly error: TRPCError; readonly shape: TRPCDefaultErrorShape }) => ITRPCErrorShape {
  return ({ error, shape }) => {
    const { code, message, problem } = map(error, registry);
    const { stack, ...data } = shape.data;
    // A stack starts with the message, so it goes with one that was replaced.
    const keepsStack = stack !== undefined && problem.status < 500 && message === error.message;
    return {
      ...shape,
      message,
      code: TRPC_ERROR_CODES_BY_KEY[code],
      data: {
        ...data,
        ...(keepsStack ? { stack } : {}),
        code,
        httpStatus: problem.status,
        problem,
      },
    };
  };
}
