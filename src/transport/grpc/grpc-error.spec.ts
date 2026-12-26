import { describe, expect, it } from 'vitest';

import { ApplicationException } from '../../application/exceptions/application.exception.js';
import { InvalidRequestException } from '../../application/exceptions/invalid-request.exception.js';
import { VersionConflictException } from '../../domain/repositories/version-conflict.exception.js';
import { ErrorStatusRegistry } from '../errors/error-status-registry.js';
import { GRPC_CODE } from './grpc-code.constants.js';
import { toGrpcError } from './grpc-error.js';

class NoteNotFoundException extends ApplicationException<typeof NoteNotFoundException.CODE> {
  static readonly CODE = 'NOTE_NOT_FOUND';

  constructor(message = 'Note not found: 42') {
    super(NoteNotFoundException.CODE, message);
  }
}

const HIDDEN = 'An unexpected error occurred.';
const ERROR_INFO = 'type.googleapis.com/google.rpc.ErrorInfo';
const BAD_REQUEST = 'type.googleapis.com/google.rpc.BadRequest';

/** The fields of a protobuf message, in order. Reads only the wire types `google.rpc.Status` uses. */
function fieldsOf(bytes: Buffer): { field: number; value: number | Buffer }[] {
  const fields: { field: number; value: number | Buffer }[] = [];
  let at = 0;
  const varint = (): number => {
    let value = 0;
    for (let shift = 0; ; shift += 7) {
      const byte = bytes.readUInt8(at++);
      value += (byte & 0x7f) * 2 ** shift;
      if (byte < 0x80) return value;
    }
  };
  while (at < bytes.length) {
    const tag = varint();
    const value = varint();
    if ((tag & 7) === 0) fields.push({ field: tag >> 3, value });
    else {
      expect(tag & 7).toBe(2);
      expect(at + value).toBeLessThanOrEqual(bytes.length);
      fields.push({ field: tag >> 3, value: bytes.subarray(at, (at += value)) });
    }
  }
  return fields;
}

const textsOf = (bytes: Buffer) => fieldsOf(bytes).map(({ field, value }) => [field, value.toString()]);

function statusOf(bytes: Buffer) {
  const fields = fieldsOf(bytes);
  return {
    code: fields.find(({ field }) => field === 1)?.value,
    message: fields.find(({ field }) => field === 2)?.value.toString(),
    details: fields
      .filter(({ field }) => field === 3)
      .map(({ value }) => {
        const [type, body] = fieldsOf(value as Buffer);
        return { type: type?.value.toString(), body: body?.value as Buffer };
      }),
  };
}

describe('toGrpcError', () => {
  it.each([
    [400, 3],
    [422, 3],
    [401, 16],
    [403, 7],
    [404, 5],
    [409, 10],
    [429, 8],
    [410, 9],
    [499, 9],
    [501, 12],
    [503, 14],
    [504, 4],
    [500, 13],
    [502, 13],
    [599, 13],
  ])('answers a code registered as %i with the gRPC code %i', (status, code) => {
    const registry = new ErrorStatusRegistry({ [NoteNotFoundException.CODE]: status });
    const error = toGrpcError(new NoteNotFoundException(), registry);
    expect(error.code).toBe(code);
    expect(error.details).toBe(status < 500 ? 'Note not found: 42' : HIDDEN);
  });

  it('sends the code of the kit as an ErrorInfo of the Google error model', () => {
    const registry = new ErrorStatusRegistry({ [NoteNotFoundException.CODE]: 404 });
    const { statusDetails } = toGrpcError(new NoteNotFoundException(), registry, { domain: 'notes.example.com' });
    const status = statusOf(statusDetails);
    expect(status).toMatchObject({ code: 5, message: 'Note not found: 42', details: [{ type: ERROR_INFO }] });
    expect(status.details).toHaveLength(1);
    expect(textsOf(status.details[0]!.body)).toEqual([
      [1, 'NOTE_NOT_FOUND'],
      [2, 'notes.example.com'],
    ]);
  });

  it('sends the errors of an invalid request as a BadRequest', () => {
    const long = 'ñ'.repeat(200); // more than 127 bytes, so its length takes two
    const error = new InvalidRequestException([
      { pointer: '#/items/0/sku', detail: long, code: 'INVALID_STRING' },
      { parameter: 'sort', detail: 'unknown field' },
      { detail: 'wrong' },
    ]);
    const { code, details, statusDetails } = toGrpcError(error, new ErrorStatusRegistry());
    expect({ code, details }).toEqual({ code: 3, details: 'The request is not valid: 3 problems' });

    const [info, badRequest] = statusOf(statusDetails).details;
    expect(textsOf(info!.body)).toEqual([[1, 'INVALID_REQUEST']]);
    expect(badRequest!.type).toBe(BAD_REQUEST);
    const violations = fieldsOf(badRequest!.body);
    expect(violations.map(({ field }) => field)).toEqual([1, 1, 1]);
    expect(violations.map(({ value }) => textsOf(value as Buffer))).toEqual([
      [
        [1, '#/items/0/sku'],
        [2, long],
        [3, 'INVALID_STRING'],
      ],
      [
        [1, 'sort'],
        [2, 'unknown field'],
      ],
      [[2, 'wrong']],
    ]);
  });

  it('lets a context choose the gRPC code of one of its exceptions', () => {
    const registry = new ErrorStatusRegistry({ [NoteNotFoundException.CODE]: 409 });
    const codes = { [NoteNotFoundException.CODE]: GRPC_CODE.ALREADY_EXISTS };
    const error = toGrpcError(new NoteNotFoundException(), registry, { codes });
    expect(error).toMatchObject({ code: 6, details: 'Note not found: 42' });
    expect(statusOf(error.statusDetails).code).toBe(6);
    expect(toGrpcError(new VersionConflictException('note-42', 3, 5), registry, { codes }).code).toBe(10);
  });

  it('answers INTERNAL to a code that is not registered, and keeps only the code', () => {
    const error = toGrpcError(new NoteNotFoundException('secret'), new ErrorStatusRegistry());
    expect(error).toMatchObject({ code: 13, details: HIDDEN });
    const status = statusOf(error.statusDetails);
    expect(status).toMatchObject({ code: 13, message: HIDDEN });
    expect(status.details.map(({ body }) => textsOf(body))).toEqual([[[1, 'NOTE_NOT_FOUND']]]);
  });

  it('hides the message and the errors from 500 on, also when the context chose the gRPC code', () => {
    const registry = new ErrorStatusRegistry({ [InvalidRequestException.CODE]: 500 });
    const thrown = new InvalidRequestException([{ pointer: '#/secret', detail: 'secret' }]);
    const error = toGrpcError(thrown, registry, { codes: { [InvalidRequestException.CODE]: GRPC_CODE.DATA_LOSS } });
    expect(error).toMatchObject({ code: 15, details: HIDDEN });
    expect(statusOf(error.statusDetails).details.map(({ type }) => type)).toEqual([ERROR_INFO]);
    expect(error.statusDetails.toString()).not.toContain('secret');
  });

  it.each([Object.assign(new Error('secret'), { code: 5, details: 'secret' }), 'secret', null, undefined])(
    'answers INTERNAL to anything that is not a kit exception, with nothing of it',
    (thrown) => {
      const error = toGrpcError(thrown, new ErrorStatusRegistry());
      expect(Object.keys(error)).toEqual(['code', 'details', 'statusDetails']);
      expect(error).toMatchObject({ code: 13, details: HIDDEN });
      expect(statusOf(error.statusDetails).details.map(({ body }) => textsOf(body))).toEqual([[[1, 'INTERNAL_ERROR']]]);
      expect(error.statusDetails.toString()).not.toContain('secret');
    },
  );
});
