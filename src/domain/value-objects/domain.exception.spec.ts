import { describe, expect, expectTypeOf, it } from 'vitest';

import { InvalidFilterFieldException } from '../querying/filter-field-registry/invalid-filter-field.exception.js';
import { InvalidBooleanException } from './boolean/invalid-boolean.exception.js';
import { InvalidDateException } from './date/invalid-date.exception.js';
import { DomainException } from './domain.exception.js';
import { InvalidEnumException } from './enum/invalid-enum.exception.js';
import { FieldIsRequiredException } from './field-is-required.exception.js';
import { InvalidNumberException } from './number/invalid-number.exception.js';
import { InvalidStringException } from './string/invalid-string.exception.js';
import { InvalidUuidException } from './uuid/invalid-uuid.exception.js';

class SampleException extends DomainException<'SAMPLE'> {
  static readonly CODE = 'SAMPLE';

  constructor(cause?: unknown) {
    super(SampleException.CODE, 'sample failure', { cause });
  }
}

describe('DomainException', () => {
  it('carries a code and a message', () => {
    const error = new SampleException();

    expect(error).toBeInstanceOf(Error);
    expect(error.code).toBe('SAMPLE');
    expect(error.message).toBe('sample failure');
    expect(error.name).toBe('SampleException');
  });

  it('types the code as the literal declared by the subclass', () => {
    expectTypeOf(new SampleException().code).toEqualTypeOf<'SAMPLE'>();
  });

  it('carries an optional cause', () => {
    const cause = new Error('root');

    expect(new SampleException(cause).cause).toBe(cause);
    expect(new SampleException().cause).toBeUndefined();
  });
});

describe('kit exception codes', () => {
  it.each([
    [InvalidFilterFieldException, 'INVALID_FILTER_FIELD'],
    [InvalidBooleanException, 'INVALID_BOOLEAN'],
    [InvalidDateException, 'INVALID_DATE'],
    [InvalidEnumException, 'INVALID_ENUM'],
    [FieldIsRequiredException, 'FIELD_IS_REQUIRED'],
    [InvalidNumberException, 'INVALID_NUMBER'],
    [InvalidStringException, 'INVALID_STRING'],
    [InvalidUuidException, 'INVALID_UUID'],
  ] as const)('%o exposes %s as a static CODE that instances carry', (Exception, code) => {
    expect(Exception.CODE).toBe(code);
    expect(new Exception('detail').code).toBe(Exception.CODE);
  });

  it('types instance codes as literals', () => {
    expectTypeOf(new InvalidUuidException('x').code).toEqualTypeOf<'INVALID_UUID'>();
    expectTypeOf(new FieldIsRequiredException('name').code).toEqualTypeOf<'FIELD_IS_REQUIRED'>();
  });
});
