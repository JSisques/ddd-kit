import { describe, expect, it } from 'vitest';

import { InvalidHexException } from './invalid-hex.exception.js';
import { HexValueObject } from './hex.value-object.js';

describe('HexValueObject', () => {
  it('accepts a valid hexadecimal value, lowercased', () => {
    const vo = new HexValueObject('FF');

    expect(vo.value).toBe('ff');
    expect(vo.toPrimitives()).toBe('ff');
  });

  it('converts to a number', () => {
    expect(new HexValueObject('ff').toNumber()).toBe(255);
    expect(new HexValueObject('1a').toNumber()).toBe(26);
    expect(new HexValueObject('1fffffffffffff').toNumber()).toBe(Number.MAX_SAFE_INTEGER);
  });

  it('refuses to convert to a number that would lose precision', () => {
    expect(() => new HexValueObject('20000000000000').toNumber()).toThrow(InvalidHexException);
    expect(() => new HexValueObject('20000000000001').toNumber()).toThrow(
      'Invalid hex: value is too large for a number without losing precision; use toBigInt()',
    );
  });

  it('converts to a bigint of any size', () => {
    expect(new HexValueObject('ff').toBigInt()).toBe(255n);
    expect(new HexValueObject('20000000000001').toBigInt()).toBe(9007199254740993n);
    expect(new HexValueObject('f'.repeat(64)).toBigInt()).toBe(2n ** 256n - 1n);
  });

  it.each([
    ['an empty string', ''],
    ['a whitespace-only string', '   '],
    ['a non-hexadecimal string', 'xyz'],
    ['a string with invalid characters', '12g'],
  ])('rejects %s', (_label, value) => {
    expect(() => new HexValueObject(value)).toThrow(InvalidHexException);
  });

  it('throws an exception with a code', () => {
    expect(() => new HexValueObject('xyz')).toThrow(
      expect.objectContaining({ code: InvalidHexException.CODE }),
    );
  });

  it('is equal to another instance with equal primitives', () => {
    expect(new HexValueObject('ff').equals(new HexValueObject('FF'))).toBe(true);
    expect(new HexValueObject('ff').equals(new HexValueObject('1a'))).toBe(false);
    expect(new HexValueObject('ff').equals(null)).toBe(false);
    expect(new HexValueObject('ff').equals(undefined)).toBe(false);
  });
});