import { textOrEmpty } from '../text-or-empty.js';
import { ValueObject } from '../value-object.js';
import { InvalidHexException } from './invalid-hex.exception.js';

/** Hexadecimal string: lowercased before validation, with nestjs-kit's rules (no Buffer, per S3). */
export class HexValueObject extends ValueObject<string> {
  private static readonly HEX_PATTERN = /^[0-9a-fA-F]+$/;

  constructor(value: string) {
    // Input that is not a string becomes '' so validation fails with the empty-hex error instead of a TypeError.
    super(textOrEmpty(value).toLowerCase());
  }

  get value(): string {
    return this._value;
  }

  protected validate(): void {
    if (!this._value || this._value.trim() === '') {
      throw new InvalidHexException('Hex value cannot be empty');
    }

    if (!HexValueObject.HEX_PATTERN.test(this._value)) {
      throw new InvalidHexException('Value must be a valid hexadecimal string');
    }
  }

  /** The hex value parsed as a base-16 number. Throws above `Number.MAX_SAFE_INTEGER`; see `toBigInt()`. */
  toNumber(): number {
    const number = parseInt(this._value, 16);
    if (!Number.isSafeInteger(number)) {
      throw new InvalidHexException('value is too large for a number without losing precision; use toBigInt()');
    }
    return number;
  }

  /** The hex value parsed as a base-16 integer of any size. */
  toBigInt(): bigint {
    return BigInt(`0x${this._value}`);
  }

  toPrimitives(): string {
    return this._value;
  }
}