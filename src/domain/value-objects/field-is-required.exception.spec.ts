import { describe, expect, it } from 'vitest';

import { DomainException } from './domain.exception.js';
import { FieldIsRequiredException } from './field-is-required.exception.js';

describe('FieldIsRequiredException', () => {
  it('is a domain exception naming the missing field', () => {
    const error = new FieldIsRequiredException('title');

    expect(error).toBeInstanceOf(DomainException);
    expect(error.code).toBe(FieldIsRequiredException.CODE);
    expect(error.message).toBe('Field is required: title');
    expect(error.field).toBe('title');
  });
});
