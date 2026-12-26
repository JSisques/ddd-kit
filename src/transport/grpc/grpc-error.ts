import type { ErrorStatusRegistry } from '../errors/error-status-registry.js';
import { toProblemDetails } from '../errors/problem-details.js';
import { GRPC_CODE, type GrpcCode } from './grpc-code.constants.js';
import { encodeStatusDetails } from './status-details.js';

const CODES_BY_STATUS: Readonly<Record<number, GrpcCode>> = {
  400: GRPC_CODE.INVALID_ARGUMENT,
  401: GRPC_CODE.UNAUTHENTICATED,
  403: GRPC_CODE.PERMISSION_DENIED,
  404: GRPC_CODE.NOT_FOUND,
  // The conflicts of the kit can be tried again, which is what ABORTED tells a client.
  409: GRPC_CODE.ABORTED,
  422: GRPC_CODE.INVALID_ARGUMENT,
  429: GRPC_CODE.RESOURCE_EXHAUSTED,
  501: GRPC_CODE.UNIMPLEMENTED,
  503: GRPC_CODE.UNAVAILABLE,
  504: GRPC_CODE.DEADLINE_EXCEEDED,
};

/** The status of a failed gRPC call. */
export interface IGrpcError {
  readonly code: GrpcCode;
  readonly details: string;
  /** The `google.rpc.Status` in protobuf, to send in the trailing metadata `GRPC_STATUS_DETAILS_KEY`. */
  readonly statusDetails: Buffer;
}

export interface IToGrpcErrorOptions {
  /** The gRPC code of an exception, by its `code`, when the one of its status is not right. */
  codes?: Readonly<Record<string, GrpcCode>>;
  /** The `domain` of the `ErrorInfo`: who owns the codes, usually the name of the service. Left out by default. */
  domain?: string;
}

/**
 * Maps anything thrown to the status of a gRPC call, the gRPC counterpart of `toProblemDetails`, with the same
 * rules: the status of the registry gives the gRPC code, below 500 the exception message is kept, and from 500
 * on it is generic, so internals do not leak. Anything that is not a kit exception is `INTERNAL`.
 *
 * `statusDetails` follows the error model of Google, which clients in other languages read: an `ErrorInfo` whose
 * `reason` is the kit exception `code` and, for an `InvalidRequestException` below 500, a `BadRequest` with
 * its `issues`.
 */
export function toGrpcError(
  error: unknown,
  registry: ErrorStatusRegistry,
  { codes = {}, domain = '' }: IToGrpcErrorOptions = {},
): IGrpcError {
  const { code: reason, status, detail, errors } = toProblemDetails(error, { registry });
  const code = codes[reason] ?? codeOfStatus(status);
  return {
    code,
    details: detail,
    statusDetails: encodeStatusDetails({ code, message: detail, reason, domain, errors }),
  };
}

function codeOfStatus(status: number): GrpcCode {
  return CODES_BY_STATUS[status] ?? (status < 500 ? GRPC_CODE.FAILED_PRECONDITION : GRPC_CODE.INTERNAL);
}
