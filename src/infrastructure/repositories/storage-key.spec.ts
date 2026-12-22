import { describe, expect, it } from 'vitest';

import { DateValueObject } from '../../domain/value-objects/date/date.value-object.js';
import { UuidValueObject } from '../../domain/value-objects/uuid/uuid.value-object.js';
import { InMemoryReadRepository } from './in-memory-read-repository.js';
import { storageKey } from './storage-key.js';

const FIRST = new Date('2026-01-01T00:00:00Z');
const SECOND = new Date('2026-01-02T00:00:00Z');

describe('storageKey', () => {
  it('keeps the views of two Date ids apart', async () => {
    const repository = new InMemoryReadRepository<Date, { day: Date; name: string }>({ idOf: (view) => view.day });
    repository.put({ day: FIRST, name: 'first' });
    repository.put({ day: SECOND, name: 'second' });

    await expect(repository.findById(new Date(FIRST))).resolves.toMatchObject({ name: 'first' });
    await expect(repository.findById(new Date(SECOND))).resolves.toMatchObject({ name: 'second' });
  });

  it('gives two date value objects their own key', () => {
    expect(storageKey(new DateValueObject(FIRST))).toBe(storageKey(new DateValueObject(new Date(FIRST))));
    expect(storageKey(new DateValueObject(FIRST))).not.toBe(storageKey(new DateValueObject(SECOND)));
  });

  it.each([
    ['a Map', new Map([['a', 1]])],
    ['a Set', new Set([1])],
    ['an instance of a class', new (class OrderId { readonly value = 1; })()],
    ['a Map inside a plain object', { tenant: 'a', parts: new Map() }],
    ['a Set inside an array', [new Set([1])]],
    ['an invalid Date', new Date(Number.NaN)],
  ])('rejects %s', (_name, id) => {
    expect(() => storageKey(id)).toThrow(TypeError);
  });

  it('keeps the keys of primitives, value objects and plain objects', () => {
    const uuid = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';

    expect(storageKey(1)).toBe('number:1');
    expect(storageKey('1')).toBe('string:1');
    expect(storageKey(new UuidValueObject(uuid))).toBe(`string:${uuid}`);
    expect(storageKey({ b: 2, a: ['x'] })).toBe('object:[["a",["x"]],["b",2]]');
    expect(storageKey({ b: 2, a: ['x'] })).toBe(storageKey({ a: ['x'], b: 2 }));
  });
});
