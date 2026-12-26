import type { IRequestIssue } from '../../application/exceptions/invalid-request.exception.js';
import type { GrpcCode } from './grpc-code.constants.js';

export interface IStatusDetails {
  code: GrpcCode;
  message: string;
  /** The `reason` of the `ErrorInfo`: the code of the kit. */
  reason: string;
  domain: string;
  /** The violations of the `BadRequest`, which is left out without them. */
  errors: readonly IRequestIssue[] | undefined;
}

/**
 * Encodes a `google.rpc.Status` as protobuf, with an `ErrorInfo` and, for an invalid request, a `BadRequest`.
 * The numbers are those of the fields in `google/rpc/status.proto` and `google/rpc/error_details.proto`.
 */
export function encodeStatusDetails({ code, message, reason, domain, errors }: IStatusDetails): Buffer {
  const errorInfo = [text(1, reason), text(2, domain)];
  const violations = errors?.map((issue) =>
    bytes(1, [text(1, issue.pointer ?? issue.parameter), text(2, issue.detail), text(3, issue.code)]),
  );
  return Buffer.concat([
    // Every code is below 128, so it is a varint of one byte.
    Buffer.from([1 << 3, code]),
    text(2, message),
    bytes(3, any('ErrorInfo', errorInfo)),
    ...(violations ? [bytes(3, any('BadRequest', violations))] : []),
  ]);
}

/** A `google.protobuf.Any` that holds a message of `google.rpc`. */
function any(type: string, message: readonly Buffer[]): Buffer[] {
  return [text(1, `type.googleapis.com/google.rpc.${type}`), bytes(2, message)];
}

/** A field of text. Protobuf does not write the empty ones. */
function text(field: number, value: string | undefined): Buffer {
  return value ? bytes(field, [Buffer.from(value)]) : Buffer.alloc(0);
}

/** A field with its length first: a text or another message. */
function bytes(field: number, parts: readonly Buffer[]): Buffer {
  const body = Buffer.concat(parts);
  return Buffer.concat([Buffer.from([(field << 3) | 2, ...varint(body.length)]), body]);
}

function varint(value: number): number[] {
  return value < 0x80 ? [value] : [(value & 0x7f) | 0x80, ...varint(value >>> 7)];
}
