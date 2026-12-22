import { describe, expect, it } from 'vitest';

import { ValueObject } from './value-object.js';

let validations = 0;

class Name extends ValueObject<string> {
  protected validate(): void {
    validations += 1;
  }

  toPrimitives(): string {
    return this._value;
  }
}

class Label extends ValueObject<string> {
  protected validate(): void {}

  toPrimitives(): string {
    return this._value;
  }
}

class Quantity extends ValueObject<number> {
  protected validate(): void {}

  toPrimitives(): number {
    return this._value;
  }
}

// Composite primitives must be a type alias: an interface has no index signature and is not assignable to ValueObjectPrimitives.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
type PointPrimitives = { x: number; y: number };

class Point extends ValueObject<PointPrimitives> {
  protected validate(): void {}

  toPrimitives(): PointPrimitives {
    return { x: this._value.x, y: this._value.y };
  }
}

// One union of array, record and scalar primitives so equals() can be checked across shapes of the same class.
type MixedPrimitives = readonly number[] | { readonly [key: string]: number } | string;

class Mixed extends ValueObject<MixedPrimitives> {
  protected validate(): void {}

  toPrimitives(): MixedPrimitives {
    return this._value;
  }
}

describe('ValueObject with array primitives', () => {
  it('is equal when arrays have the same length and equal elements in order', () => {
    expect(new Mixed([1, 2, 3]).equals(new Mixed([1, 2, 3]))).toBe(true);
  });

  it('is not equal when arrays differ in length, order or any element', () => {
    expect(new Mixed([1, 2, 3]).equals(new Mixed([1, 2]))).toBe(false);
    expect(new Mixed([1, 2, 3]).equals(new Mixed([1, 3, 2]))).toBe(false);
    expect(new Mixed([1, 2, 3]).equals(new Mixed([1, 2, 4]))).toBe(false);
  });

  it('compares NaN elements equal, like scalars', () => {
    expect(new Mixed([NaN]).equals(new Mixed([NaN]))).toBe(true);
  });

  it('is not equal to a record primitive, even with matching numeric keys', () => {
    expect(new Mixed([1, 2, 3]).equals(new Mixed({ 0: 1, 1: 2, 2: 3 }))).toBe(false);
  });

  it('is not equal between an empty array and an empty record', () => {
    expect(new Mixed([]).equals(new Mixed({}))).toBe(false);
  });

  it('is not equal to a scalar primitive', () => {
    expect(new Mixed([1, 2, 3]).equals(new Mixed('scalar'))).toBe(false);
  });
});

// A composite with an optional field, another composite inside and a list of records.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
type AddressPrimitives = {
  street: string;
  extra: string | null;
  location: { x: number; y: number };
  contacts: { name: string; phones: string[] }[];
};

class Address extends ValueObject<AddressPrimitives> {
  protected validate(): void {}

  toPrimitives(): AddressPrimitives {
    return this._value;
  }
}

describe('ValueObject with null and nested primitives', () => {
  const address = (changes: Partial<AddressPrimitives> = {}): Address =>
    new Address({
      street: 'Main',
      extra: null,
      location: { x: 1, y: 2 },
      contacts: [{ name: 'ana', phones: ['1', '2'] }],
      ...changes,
    });

  it('is equal when every nested field is equal', () => {
    expect(address().equals(address())).toBe(true);
    expect(address({ location: { y: 2, x: 1 } }).equals(address())).toBe(true);
  });

  it.each<[string, Partial<AddressPrimitives>]>([
    ['null and a text', { extra: '' }],
    ['a field of a nested record', { location: { x: 1, y: 3 } }],
    ['the length of a list', { contacts: [] }],
    ['a value inside a list of records', { contacts: [{ name: 'ana', phones: ['1', '3'] }] }],
  ])('is not equal when they differ in %s', (_label, changes) => {
    expect(address(changes).equals(address())).toBe(false);
    expect(address().equals(address(changes))).toBe(false);
  });
});

describe('ValueObject with composite primitives', () => {
  it('is equal when every field of the primitives is equal', () => {
    expect(new Point({ x: 1, y: 2 }).equals(new Point({ x: 1, y: 2 }))).toBe(true);
  });

  it('is not equal when any field differs', () => {
    expect(new Point({ x: 1, y: 2 }).equals(new Point({ x: 1, y: 3 }))).toBe(false);
  });

  it('is not equal to a scalar value object', () => {
    expect(new Point({ x: 1, y: 2 }).equals(new Name('a'))).toBe(false);
  });
});

describe('ValueObject options', () => {
  interface IMaxOptions {
    max: number;
  }

  it('does not compile when a subclass omits options that its type requires', () => {
    class Forgetful extends ValueObject<string, IMaxOptions> {
      constructor(value: string) {
        // @ts-expect-error the options are required
        super(value);
      }

      protected validate(): void {}

      toPrimitives(): string {
        return this._value;
      }
    }

    expect(new Forgetful('a').toPrimitives()).toBe('a');
  });

  it('copies the options, with their dates, arrays and nested objects', () => {
    interface IRules {
      from: Date;
      tags: string[];
      nested: { names: string[] };
      pattern: RegExp;
    }

    class Ruled extends ValueObject<string, IRules> {
      get rules(): IRules {
        return this.options;
      }

      protected validate(): void {}

      toPrimitives(): string {
        return this._value;
      }
    }

    const options: IRules = { from: new Date(0), tags: ['a'], nested: { names: ['b'] }, pattern: /a/ };
    const ruled = new Ruled('a', options);
    options.from.setTime(99);
    options.tags.length = 0;
    options.nested.names.push('c');

    expect(ruled.rules).toEqual({ from: new Date(0), tags: ['a'], nested: { names: ['b'] }, pattern: /a/ });
    expect(ruled.rules.pattern).toBe(options.pattern);
  });

  it('lets a subclass omit options whose type includes undefined', () => {
    class Lenient extends ValueObject<string, IMaxOptions | undefined> {
      protected validate(): void {
        if (this.options !== undefined && this._value.length > this.options.max) throw new Error('too long');
      }

      toPrimitives(): string {
        return this._value;
      }
    }

    expect(new Lenient('abc').toPrimitives()).toBe('abc');
    expect(new Lenient('abc', { max: 3 }).toPrimitives()).toBe('abc');
    expect(() => new Lenient('abcd', { max: 3 })).toThrow('too long');
  });
});

describe('ValueObject', () => {
  it('runs validate() on construction', () => {
    validations = 0;
    new Name('a');
    expect(validations).toBe(1);
  });

  it('is equal to another value object of the same class with equal primitives', () => {
    expect(new Name('a').equals(new Name('a'))).toBe(true);
  });

  it('is not equal when the primitives differ', () => {
    expect(new Name('a').equals(new Name('b'))).toBe(false);
  });

  it('is not equal to a value object of another class with the same primitives', () => {
    expect(new Name('a').equals(new Label('a'))).toBe(false);
  });

  it('treats 0 and -0 as equal in a scalar, an array and a record', () => {
    expect(new Quantity(0).equals(new Quantity(-0))).toBe(true);
    expect(new Mixed([0]).equals(new Mixed([-0]))).toBe(true);
    expect(new Mixed({ a: 0 }).equals(new Mixed({ a: -0 }))).toBe(true);
  });

  it('is equal when both scalars are NaN', () => {
    expect(new Quantity(NaN).equals(new Quantity(NaN))).toBe(true);
    expect(new Quantity(NaN).equals(new Quantity(0))).toBe(false);
  });

  it('is not equal to null or undefined', () => {
    expect(new Name('a').equals(null)).toBe(false);
    expect(new Name('a').equals(undefined)).toBe(false);
  });
});
