import { describe, expect, it } from 'vitest';

import { InvalidPhoneException } from './invalid-phone.exception.js';
import { PhoneValueObject } from './phone.value-object.js';

describe('PhoneValueObject', () => {
  it('accepts a phone number in international format', () => {
    const vo = new PhoneValueObject('+1234567890');

    expect(vo.value).toBe('+1234567890');
    expect(vo.toPrimitives()).toBe('+1234567890');
  });

  it.each([
    ['a number with spaces', '+34 612 345 678', '+34612345678'],
    ['a number with every separator', ' +1 (234) 567-89.01 ', '+12345678901'],
    ['the shortest valid number, 7 digits', '+1234567', '+1234567'],
    ['the longest valid number, 15 digits', '+123456789012345', '+123456789012345'],
  ])('accepts %s', (_label, value, expected) => {
    expect(new PhoneValueObject(value).value).toBe(expected);
  });

  it.each([
    ['an empty string', ''],
    ['a value with no digits', 'abc'],
    ['a number without +, whose country is unknown', '600123456'],
    ['a trunk prefix, which is not dialed from abroad', '+44 (0)20 7946 0958'],
    ['a trunk prefix with spaces', '+44 ( 0 ) 20 7946 0958'],
    ['an extension', '+34 600 123 456 ext 12'],
    ['letters before the number', 'abc+1234567'],
    ['a + in the middle', '+34+600123456'],
    ['another character', '+34/600123456'],
    ['a number with only 3 digits', '+123'],
    ['a number with 6 digits', '+123456'],
    ['a number with more than 15 digits', '+12345678901234567'],
    ['a number whose first digit is 0, outside the reference pattern', '+0123456789'],
  ])('rejects %s', (_label, value) => {
    expect(() => new PhoneValueObject(value)).toThrow(InvalidPhoneException);
  });

  it('rejects nullish values, coerced to an empty string', () => {
    expect(() => new PhoneValueObject(null as unknown as string)).toThrow(InvalidPhoneException);
    expect(() => new PhoneValueObject(undefined as unknown as string)).toThrow(InvalidPhoneException);
  });

  it('throws an exception with a code', () => {
    expect(() => new PhoneValueObject('abc')).toThrow(
      expect.objectContaining({ code: InvalidPhoneException.CODE }),
    );
  });

  it('reports the failure reason in the message', () => {
    expect(() => new PhoneValueObject('')).toThrow('Invalid phone: Invalid phone number format');
    expect(() => new PhoneValueObject('+123456')).toThrow(
      'Invalid phone: Phone number must be between 7 and 15 digits',
    );
  });

  it('is equal to another instance with the same phone number', () => {
    const a = new PhoneValueObject('+1234567890');

    expect(a.equals(new PhoneValueObject('+1 234 567 890'))).toBe(true);
    expect(a.equals(new PhoneValueObject('+1987654321'))).toBe(false);
  });

  it.each([
    '+44( 0 )20 7946 0958',
    '+44 ((0))20 7946 0958',
    '+34600123456#12',
    '+34600123456;ext=1',
    'tel:+34600123456',
    '+34600\uff1123456',
  ])('rejects %s instead of storing another number', (value) => {
    expect(() => new PhoneValueObject(value)).toThrow(InvalidPhoneException);
  });
});