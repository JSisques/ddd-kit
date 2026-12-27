import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { ApplicationException } from '../../src/application/index.js';
import { GRPC_CODE, toGrpcError } from '../../src/transport/grpc/index.js';
import { ErrorStatusRegistry } from '../../src/transport/index.js';
import { sourceFiles } from '../architecture/import-specifiers.js';

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '../../src');

// The gRPC code of every exception of the kit, chosen on purpose. A new exception fails this test until it
// is added here: check that the code its status gives is the right one for a gRPC client.
const { INVALID_ARGUMENT, INTERNAL } = GRPC_CODE;
const EXPECTED: Readonly<Record<string, number>> = {
  FIELD_IS_REQUIRED: INVALID_ARGUMENT,
  INVALID_BOOLEAN: INVALID_ARGUMENT,
  INVALID_COLOR: INVALID_ARGUMENT,
  INVALID_DATE: INVALID_ARGUMENT,
  INVALID_DIMENSIONS: INVALID_ARGUMENT,
  INVALID_EMAIL: INVALID_ARGUMENT,
  INVALID_ENUM: INVALID_ARGUMENT,
  INVALID_FILENAME: INVALID_ARGUMENT,
  INVALID_FILTER_FIELD: INVALID_ARGUMENT,
  INVALID_HEX: INVALID_ARGUMENT,
  INVALID_IP: INVALID_ARGUMENT,
  INVALID_JSON: INVALID_ARGUMENT,
  INVALID_LENGTH_UNIT: INVALID_ARGUMENT,
  INVALID_LOCALE: INVALID_ARGUMENT,
  INVALID_MIME_TYPE: INVALID_ARGUMENT,
  INVALID_NUMBER: INVALID_ARGUMENT,
  INVALID_NUMERIC_RANGE: INVALID_ARGUMENT,
  INVALID_PHONE: INVALID_ARGUMENT,
  INVALID_PHONE_CODE: INVALID_ARGUMENT,
  INVALID_REQUEST: INVALID_ARGUMENT,
  INVALID_SLUG: INVALID_ARGUMENT,
  INVALID_STRING: INVALID_ARGUMENT,
  INVALID_TIMEZONE: INVALID_ARGUMENT,
  INVALID_URL: INVALID_ARGUMENT,
  INVALID_UUID: INVALID_ARGUMENT,
  INVALID_VECTOR: INVALID_ARGUMENT,
  IDEMPOTENCY_KEY_REUSED: INVALID_ARGUMENT,
  UNAUTHENTICATED: GRPC_CODE.UNAUTHENTICATED,
  FORBIDDEN: GRPC_CODE.PERMISSION_DENIED,
  VERSION_CONFLICT: GRPC_CODE.ABORTED,
  MESSAGE_IN_PROGRESS: GRPC_CODE.ABORTED,
  CIRCUIT_OPEN: GRPC_CODE.UNAVAILABLE,
  JOB_NOT_PUBLISHED: GRPC_CODE.UNAVAILABLE,
  TIMEOUT: GRPC_CODE.DEADLINE_EXCEEDED,
  // Faults of the server, which no client can correct.
  HANDLER_ALREADY_REGISTERED: INTERNAL,
  HANDLER_NOT_FOUND: INTERNAL,
  INVALID_JOB_DATA: INTERNAL,
  MESSAGE_REJECTED: INTERNAL,
  UNIT_OF_WORK_NOT_ACTIVE: INTERNAL,
};

class AnyException extends ApplicationException {
  constructor(code: string) {
    super(code, 'any');
  }
}

describe('gRPC codes contract', () => {
  it('has a gRPC code chosen for each exception of the kit', () => {
    const codes = sourceFiles(SRC).flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/static readonly CODE = '(\w+)'/g)].map(([, code]) => code),
    );
    expect(codes.sort()).toEqual(Object.keys(EXPECTED).sort());
  });

  it.each(Object.entries(EXPECTED))('answers %s with %i', (code, grpcCode) => {
    expect(toGrpcError(new AnyException(code), new ErrorStatusRegistry()).code).toBe(grpcCode);
  });
});
