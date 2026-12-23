import { textOrEmpty } from '../text-or-empty.js';
import { ValueObject } from '../value-object.js';
import { InvalidPhoneException } from './invalid-phone.exception.js';

/**
 * Phone number with its country code, stored as E.164: a mandatory `+` and 7 to 15 digits. Spaces, `.`,
 * `-` and parentheses are removed. Anything else is rejected, and so is the trunk prefix written as `(0)`. A
 * trunk `0` written in another way, such as `+44 020`, is kept: in some countries it is part of the number
 * ([ADR-0026](../../../../docs/decisions/0026-a-phone-number-needs-its-country-code.md)).
 */
export class PhoneValueObject extends ValueObject<string> {
  private static readonly PHONE_PATTERN = /^\+[1-9]\d{1,14}$/;
  private static readonly SEPARATORS = /[\s.()-]/g;
  private static readonly TRUNK_PREFIX = /\(\s*0\s*\)/;

  constructor(value: string) {
    // Input that is not a string becomes '' so validation fails with the format error instead of a TypeError.
    super(PhoneValueObject.normalize(textOrEmpty(value)));
  }

  get value(): string {
    return this._value;
  }

  protected validate(): void {
    if (!PhoneValueObject.PHONE_PATTERN.test(this._value))
      throw new InvalidPhoneException('Invalid phone number format');
    // Length 8 means '+' plus the 7 minimum digits; the pattern already rejects more than 15 digits.
    if (this._value.length < 8) throw new InvalidPhoneException('Phone number must be between 7 and 15 digits');
  }

  private static normalize(value: string): string {
    // Left as it is, a trunk prefix fails validation: its 0 is not part of the international number.
    if (PhoneValueObject.TRUNK_PREFIX.test(value)) return value;
    return value.replace(PhoneValueObject.SEPARATORS, '');
  }

  toPrimitives(): string {
    return this._value;
  }
}