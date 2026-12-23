import { describe, expect, it } from 'vitest';

import { InvalidJsonException } from './invalid-json.exception.js';
import { JsonValueObject } from './json.value-object.js';

describe('JsonValueObject', () => {
  it('accepts a plain object', () => {
    const vo = new JsonValueObject({ name: 'ana', age: 30 });

    expect(vo.value).toEqual({ name: 'ana', age: 30 });
    expect(vo.toPrimitives()).toBe('{"age":30,"name":"ana"}');
  });

  it('parses a JSON string into the same object', () => {
    const vo = new JsonValueObject('{"name":"ana","age":30}');

    expect(vo.value).toEqual({ name: 'ana', age: 30 });
    expect(vo.toPrimitives()).toBe('{"age":30,"name":"ana"}');
  });

  it('treats nullish input as an empty object', () => {
    expect(new JsonValueObject().isEmpty()).toBe(true);
    expect(new JsonValueObject(null as unknown as Record<string, unknown>).isEmpty()).toBe(true);
  });

  it.each([
    ['an invalid JSON string', '{oops'],
    ['a JSON string of an array', '[1,2]'],
    ['an array value', [1, 2] as unknown as Record<string, unknown>],
    ['a primitive value', 42 as unknown as Record<string, unknown>],
  ])('rejects %s', (_label, value) => {
    expect(() => new JsonValueObject(value)).toThrow(InvalidJsonException);
  });

  it('rejects an empty object only when allowEmpty is false', () => {
    expect(() => new JsonValueObject({})).not.toThrow();
    expect(() => new JsonValueObject({}, { allowEmpty: false })).toThrow(InvalidJsonException);
    expect(() => new JsonValueObject({}, { allowEmpty: false })).toThrow(
      expect.objectContaining({ message: 'Invalid JSON: JSON cannot be empty' }),
    );
  });

  it.each([
    ['a depth violation', { a: { b: { c: 1 } } }, { maxDepth: 2 }],
    ['a missing required key', { a: 1 }, { requiredKeys: ['a', 'b'] }],
    ['a disallowed key', { a: 1, b: 2 }, { allowedKeys: ['a'] }],
    ['a schema mismatch', { a: 1 }, { schema: { a: 'string' } }],
    ['null where the schema wants an object', { a: null }, { schema: { a: 'object' } }],
    ['an array where the schema wants an object', { a: [] }, { schema: { a: 'object' } }],
    ['a missing schema key', { a: 1 }, { schema: { a: 'number', tags: 'array' } }],
  ])('rejects %s', (_label, value, options) => {
    expect(() => new JsonValueObject(value, options)).toThrow(InvalidJsonException);
  });

  it('accepts a value that satisfies its schema', () => {
    expect(() => new JsonValueObject({ a: 1, tags: ['x'] }, { schema: { a: 'number', tags: 'array' } })).not.toThrow();
  });

  it('throws an exception with a code', () => {
    expect(() => new JsonValueObject('[1,2]')).toThrow(expect.objectContaining({ code: InvalidJsonException.CODE }));
  });

  it('accepts an object where the schema wants an object', () => {
    expect(() => new JsonValueObject({ a: {} }, { schema: { a: 'object' } })).not.toThrow();
  });

  it('returns a stored null instead of the default', () => {
    const vo = new JsonValueObject({ a: null });

    expect(vo.getOrDefault('a', 'fallback')).toBeNull();
    expect(vo.getOrDefault('b', 'fallback')).toBe('fallback');
  });

  it('formats and inspects the value', () => {
    const vo = new JsonValueObject({ a: 1, b: { c: 2 } });

    expect(vo.toString()).toBe('{"a":1,"b":{"c":2}}');
    expect(vo.toString(true)).toBe('{\n  "a": 1,\n  "b": {\n    "c": 2\n  }\n}');
    expect(vo.size()).toBe(2);
    expect(vo.hasKey('b')).toBe(true);
    expect(vo.get('a')).toBe(1);
    expect(vo.getOrDefault('missing', 'fallback')).toBe('fallback');
    expect(vo.keys()).toEqual(['a', 'b']);
    expect(vo.values()).toEqual([1, { c: 2 }]);
    expect(vo.entries()).toEqual([
      ['a', 1],
      ['b', { c: 2 }],
    ]);
    expect(vo.getNested('b.c')).toBe(2);
    expect(vo.validateSchema({ a: 'number' })).toBe(true);
  });

  it('merges shallowly or deeply', () => {
    const base = new JsonValueObject({ a: { x: 1 }, b: 1 });
    const other = new JsonValueObject({ a: { y: 2 } });

    expect(base.merge(other).value).toEqual({ a: { y: 2 }, b: 1 });
    expect(base.merge(other, true).value).toEqual({ a: { x: 1, y: 2 }, b: 1 });
  });

  it('picks, omits, transforms and filters into new instances', () => {
    const vo = new JsonValueObject({ a: 1, b: 2, c: 3 });

    expect(vo.pick(['a', 'c']).value).toEqual({ a: 1, c: 3 });
    expect(vo.omit(['b']).value).toEqual({ a: 1, c: 3 });
    expect(vo.transform((key, value) => [key.toUpperCase(), value]).value).toEqual({ A: 1, B: 2, C: 3 });
    expect(vo.filter((_key, value) => typeof value === 'number' && value > 1).value).toEqual({ b: 2, c: 3 });
    expect(vo.value).toEqual({ a: 1, b: 2, c: 3 });
  });

  it('sets nested values without mutating the original', () => {
    const vo = new JsonValueObject({ user: { name: 'ana' } });
    const updated = vo.setNested('user.age', 30);

    expect(updated.getNested('user.age')).toBe(30);
    expect(vo.getNested('user.age')).toBeUndefined();
  });

  it('does not change with the object it was built from', () => {
    const source: Record<string, unknown> = { a: { b: [1, { c: 2 }] } };
    const vo = new JsonValueObject(source, { allowedKeys: ['a'] });

    source.evil = 2;
    ((source.a as Record<string, unknown>).b as unknown[]).push(3);

    expect(vo.toString()).toBe('{"a":{"b":[1,{"c":2}]}}');
  });

  it('exposes a value that is frozen at every level', () => {
    const vo = new JsonValueObject('{"a":{"b":[1,{"c":2}]}}');
    const { a } = vo.value as { a: { b: unknown[] } };

    expect(() => Object.assign(vo.value, { evil: 1 })).toThrow(TypeError);
    expect(() => Object.assign(a, { evil: 1 })).toThrow(TypeError);
    expect(() => a.b.push(1)).toThrow(TypeError);
    expect(() => Object.assign(a.b[1] as object, { c: 3 })).toThrow(TypeError);
    expect(vo.toString()).toBe('{"a":{"b":[1,{"c":2}]}}');
  });

  it('copies the values it takes in its methods', () => {
    const nested = { n: 1 };
    const updated = new JsonValueObject({}).setNested('a.b', nested);

    nested.n = 2;

    expect(updated.toString()).toBe('{"a":{"b":{"n":1}}}');
  });

  it('copies a value used twice, and rejects a circular one', () => {
    const shared = { n: 1 };
    const circular: Record<string, unknown> = {};
    circular.self = { circular };

    expect(new JsonValueObject({ a: shared, b: shared }).toString()).toBe('{"a":{"n":1},"b":{"n":1}}');
    expect(() => new JsonValueObject(circular)).toThrow(InvalidJsonException);
  });

  it('copies deeply nested JSON without overflowing the stack', () => {
    const depth = 50_000;
    const json = `${'{"a":'.repeat(depth)}1${'}'.repeat(depth)}`;

    expect(new JsonValueObject(json).size()).toBe(1);
  });

  it('clones deeply', () => {
    const vo = new JsonValueObject({ a: { b: 1 } });
    const clone = vo.clone(true);

    expect(clone.value).toEqual(vo.value);
    expect(clone.value.a).not.toBe(vo.value.a);
  });

  it('is equal to another instance with equal primitives', () => {
    expect(new JsonValueObject({ a: 1 }).equals(new JsonValueObject({ a: 1 }))).toBe(true);
    expect(new JsonValueObject({ a: 1 }).equals(new JsonValueObject({ a: 2 }))).toBe(false);
    expect(new JsonValueObject({ a: 1 }).equals(null)).toBe(false);
  });

  describe('keys inherited from Object.prototype', () => {
    const empty = new JsonValueObject({});

    it('do not satisfy the required keys or the schema', () => {
      expect(() => new JsonValueObject({}, { requiredKeys: ['toString', 'constructor'] })).toThrow(
        'Invalid JSON: Missing required keys: toString, constructor',
      );
      expect(empty.validateSchema({ toString: 'function' })).toBe(false);
    });

    it('are not found by the readers', () => {
      expect(empty.hasKey('constructor')).toBe(false);
      expect(empty.get('toString')).toBeUndefined();
      expect(empty.getOrDefault('toString', 'x')).toBe('x');
      expect(empty.getNested('constructor.name')).toBeUndefined();
      expect(empty.pick(['toString']).size()).toBe(0);
    });

    it('are found when the JSON has them as its own', () => {
      const vo = new JsonValueObject({ toString: 'mine' } as Record<string, unknown>, { requiredKeys: ['toString'] });

      expect(vo.get('toString')).toBe('mine');
      expect(vo.pick(['toString']).keys()).toEqual(['toString']);
    });
  });

  it('reads nested items by index, and nothing below null or a missing key', () => {
    const vo = new JsonValueObject({ items: [{ n: 1 }], none: null });

    expect(vo.getNested('items.0.n')).toBe(1);
    expect(vo.getNested('none.n')).toBeUndefined();
    expect(vo.getNested('missing.n')).toBeUndefined();
  });

  describe('an own __proto__ key, as JSON.parse creates', () => {
    const json = '{"__proto__":{"admin":true}}';
    const hostile = new JsonValueObject(json);
    const expectHarmless = (vo: JsonValueObject): void => {
      expect(Object.getPrototypeOf(vo.value)).toBe(Object.prototype);
      expect((vo.value as { admin?: unknown }).admin).toBeUndefined();
    };

    it.each([
      ['merge', () => new JsonValueObject({ a: 1 }).merge(hostile), '{"a":1,"__proto__":{"admin":true}}'],
      ['a deep merge', () => new JsonValueObject({ a: 1 }).merge(hostile, true), '{"a":1,"__proto__":{"admin":true}}'],
      ['pick', () => hostile.pick(['__proto__']), json],
      ['omit', () => hostile.omit(['a']), json],
      ['filter', () => hostile.filter(() => true), json],
      ['transform', () => hostile.transform((key, value) => [key, value]), json],
      ['setNested', () => new JsonValueObject({}).setNested('__proto__', { admin: true }), json],
      ['setNested below it', () => new JsonValueObject({}).setNested('__proto__.admin', true), json],
      ['clone', () => hostile.clone(true), json],
    ])('stays a normal key after %s', (_label, build, expected) => {
      const vo = build();

      expectHarmless(vo);
      expect(vo.toString()).toBe(expected);
    });

    it('stays a normal key at a nested level of a deep merge', () => {
      const merged = new JsonValueObject({ user: { name: 'ana' } }).merge(new JsonValueObject(`{"user":${json}}`), true);

      expect(merged.getNested('user.admin')).toBeUndefined();
      expect((merged.get('user') as { admin?: unknown }).admin).toBeUndefined();
      expect(merged.toString()).toBe('{"user":{"name":"ana","__proto__":{"admin":true}}}');
    });

    it('is checked against the allowed keys', () => {
      expect(() => new JsonValueObject({ a: 1 }, { allowedKeys: ['a'] }).merge(hostile, true)).toThrow(
        InvalidJsonException,
      );
    });
  });

  describe('setNested across an array', () => {
    const vo = new JsonValueObject({ items: [{ n: 1 }, { n: 2 }], tags: ['a', 'b'] });

    it('changes one item and keeps the others', () => {
      expect(vo.setNested('items.0.n', 9).toString()).toBe('{"items":[{"n":9},{"n":2}],"tags":["a","b"]}');
      expect(vo.setNested('tags.1', 'c').toString()).toBe('{"items":[{"n":1},{"n":2}],"tags":["a","c"]}');
      expect(vo.toString()).toBe('{"items":[{"n":1},{"n":2}],"tags":["a","b"]}');
    });

    it.each(['items.2.n', 'items.2', 'items.-1.n', 'items.00.n', 'items.n', 'tags.length'])(
      'rejects the path %s, which names no item',
      (path) => {
        expect(() => vo.setNested(path, 9)).toThrow(InvalidJsonException);
      },
    );
  });

  describe('values that are not JSON', () => {
    class Money {
      amount = 1;
    }

    it.each([
      ['a bigint', 1n],
      ['undefined', undefined],
      ['NaN', Number.NaN],
      ['Infinity', Number.POSITIVE_INFINITY],
      ['a function', () => 1],
      ['a symbol', Symbol('s')],
      ['a Date', new Date(0)],
      ['a Map', new Map()],
      ['a class instance', new Money()],
      ['an array with a hole', new Array<unknown>(1)],
    ])('rejects %s at any level', (_label, value) => {
      expect(() => new JsonValueObject({ a: value })).toThrow(InvalidJsonException);
      expect(() => new JsonValueObject({ a: [{ b: value }] })).toThrow(InvalidJsonException);
      expect(() => new JsonValueObject({}).setNested('a.b', value)).toThrow(InvalidJsonException);
    });

    it.each([new Date(0), new Map(), new Money()])('rejects %o as the whole value', (value) => {
      expect(() => new JsonValueObject(value as unknown as Record<string, unknown>)).toThrow(
        'Invalid JSON: Value must be a plain object',
      );
    });

    it('names the key it rejects', () => {
      expect(() => new JsonValueObject({ a: { total: Number.NaN } })).toThrow(
        'Invalid JSON: "total" is not a JSON value: it must be a string, finite number, boolean, null, array or plain object',
      );
    });

    it('accepts every kind of JSON value, and objects without a prototype', () => {
      const json = '{"s":"","n":-1.5,"t":true,"z":null,"l":[1,"a",[null]],"o":{}}';
      const bare = Object.assign(Object.create(null) as Record<string, unknown>, { a: 1 });

      expect(new JsonValueObject(json).toString()).toBe(json);
      expect(new JsonValueObject(bare).toString()).toBe('{"a":1}');
    });
  });

  describe('maxDepth', () => {
    const nested = (levels: number): string => `${'{"a":'.repeat(levels)}1${'}'.repeat(levels)}`;

    it.each([6, 1_000, 3_000, 100_000])('rejects %i levels over a limit of 5 with the typed exception', (levels) => {
      expect(() => new JsonValueObject(nested(levels), { maxDepth: 5 })).toThrow(
        'Invalid JSON: JSON exceeds the maximum allowed depth (5)',
      );
    });

    it('accepts a value at the limit, and only {} with a limit of 0', () => {
      expect(() => new JsonValueObject(nested(5), { maxDepth: 5 })).not.toThrow();
      expect(() => new JsonValueObject({ a: [1] }, { maxDepth: 2 })).not.toThrow();
      expect(() => new JsonValueObject({ a: [1] }, { maxDepth: 1 })).toThrow(InvalidJsonException);
      expect(() => new JsonValueObject({ a: [] }, { maxDepth: 1 })).not.toThrow();
      expect(() => new JsonValueObject({}, { maxDepth: 0 })).not.toThrow();
      expect(() => new JsonValueObject({ a: 1 }, { maxDepth: 0 })).toThrow(InvalidJsonException);
    });

    it.each([Number.NaN, -1, 1.5, Number.POSITIVE_INFINITY])('rejects the option %s', (maxDepth) => {
      expect(() => new JsonValueObject({}, { maxDepth })).toThrow(
        'Invalid JSON: maxDepth must be a non-negative integer',
      );
    });
  });

  it('rejects an undefined value even when its key is required', () => {
    expect(() => new JsonValueObject({ a: undefined }, { requiredKeys: ['a'] })).toThrow(InvalidJsonException);
  });

  it('sets an item of an array inside an array', () => {
    expect(new JsonValueObject({ g: [[1, 2], [3]] }).setNested('g.0.1', 9).toString()).toBe('{"g":[[1,9],[3]]}');
  });

  it('rejects arrays deeper than maxDepth with the typed exception', () => {
    const json = `{"a":${'['.repeat(3_000)}1${']'.repeat(3_000)}}`;

    expect(() => new JsonValueObject(json, { maxDepth: 5 })).toThrow(InvalidJsonException);
  });

  it('is equal whatever the order of the keys, at any depth', () => {
    const a = new JsonValueObject({ a: 1, b: { c: [{ d: 1, e: null }], f: 2 } });
    const b = new JsonValueObject({ b: { f: 2, c: [{ e: null, d: 1 }] }, a: 1 });

    expect(a.equals(b)).toBe(true);
    expect(a.toPrimitives()).toBe('{"a":1,"b":{"c":[{"d":1,"e":null}],"f":2}}');
    expect(b.toPrimitives()).toBe(a.toPrimitives());
  });

  it('is not equal when the items of an array are in another order', () => {
    expect(new JsonValueObject({ a: [1, 2] }).equals(new JsonValueObject({ a: [2, 1] }))).toBe(false);
  });

  it('keeps the order of the keys in value and toString()', () => {
    const vo = new JsonValueObject({ b: 1, a: 2 });

    expect(Object.keys(vo.value)).toEqual(['b', 'a']);
    expect(vo.toString()).toBe('{"b":1,"a":2}');
  });
});