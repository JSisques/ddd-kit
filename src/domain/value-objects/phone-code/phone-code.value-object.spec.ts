import { describe, expect, it } from 'vitest';

import { InvalidPhoneCodeException } from './invalid-phone-code.exception.js';
import { PhoneCodeValueObject } from './phone-code.value-object.js';

describe('PhoneCodeValueObject', () => {
  it('accepts a phone code in international format', () => {
    const vo = new PhoneCodeValueObject('+34');

    expect(vo.value).toBe('+34');
    expect(vo.toPrimitives()).toBe('+34');
  });

  it.each([
    ['a national code, normalized with a leading +', '34', '+34'],
    ['a code between separators', ' (+34) ', '+34'],
    ['the shortest valid code, +1', '+1', '+1'],
    ['a code with no +, normalized', '1', '+1'],
    ['a three-digit code', '+998', '+998'],
    ['the code of South Sudan', '+211', '+211'],
    ['the code of American Samoa', '+1684', '+1684'],
    ['a formatted code of a +1 territory', '+1 (242)', '+1242'],
  ])('accepts %s', (_label, value, expected) => {
    expect(new PhoneCodeValueObject(value).value).toBe(expected);
  });

  it.each([
    ['an empty string', ''],
    ['a value with no digits', 'invalid'],
    ['a letter inside the code', '3a4'],
    ['a letter after the code', '+34 x'],
    ['another character inside the code', '+3/4'],
    ['a code whose first digit is 0, outside the reference pattern', '+0123'],
    ['a code longer than 5 characters', '+12345'],
    ['a code not in the common list', '+999'],
    ['a four-digit code, which no country uses', '+1234'],
    ['the old code of American Samoa', '+684'],
  ])('rejects %s', (_label, value) => {
    expect(() => new PhoneCodeValueObject(value)).toThrow(InvalidPhoneCodeException);
  });

  it('rejects nullish values, coerced to an empty string', () => {
    expect(() => new PhoneCodeValueObject(null as unknown as string)).toThrow(InvalidPhoneCodeException);
    expect(() => new PhoneCodeValueObject(undefined as unknown as string)).toThrow(InvalidPhoneCodeException);
  });

  it('throws an exception with a code', () => {
    expect(() => new PhoneCodeValueObject('abc')).toThrow(
      expect.objectContaining({ code: InvalidPhoneCodeException.CODE }),
    );
  });

  it('reports the failure reason in the message', () => {
    expect(() => new PhoneCodeValueObject('')).toThrow('Invalid phone code: length must be at least 2');
    expect(() => new PhoneCodeValueObject('+12345')).toThrow('Invalid phone code: length must be at most 5');
    expect(() => new PhoneCodeValueObject('+0123')).toThrow(
      'Invalid phone code: value does not match /^\\+[1-9]\\d{0,3}$/',
    );
    expect(() => new PhoneCodeValueObject('+999')).toThrow(
      'Invalid phone code: Phone code +999 is not recognized as a valid country code',
    );
  });

  it('is equal to another instance with the same phone code', () => {
    const a = new PhoneCodeValueObject('+34');

    expect(a.equals(new PhoneCodeValueObject('34'))).toBe(true);
    expect(a.equals(new PhoneCodeValueObject('+1'))).toBe(false);
  });
});