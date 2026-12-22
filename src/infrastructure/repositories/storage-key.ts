import { ValueObject } from '../../domain/value-objects/value-object.js';

/** Rejects the objects whose content JSON drops, because two different ones would share a key. */
function assertPlain(value: unknown): void {
  if (typeof value !== 'object' || value === null || value instanceof ValueObject) return;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return;
  const prototype: unknown = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && prototype !== Object.prototype && prototype !== null) {
    throw new TypeError(
      `storageKey: an id must be a primitive, a value object, a valid Date or a plain object, got ${value.constructor.name}`,
    );
  }
  for (const nested of Object.values(value)) assertPlain(nested);
}

const byKey = ([a]: [string, unknown], [b]: [string, unknown]): number => (a < b ? -1 : Number(a > b));

/** `JSON.stringify` replacer that sorts the keys of every record. */
const sortKeys = (_key: string, value: unknown): unknown =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(byKey))
    : value;

/**
 * Turns an id into a map key. Value objects are keyed by their primitives, so two equal ids give the
 * same key; the type is part of the key, so `1` and `'1'` stay apart. A `Date` is keyed by its instant.
 * Throws a `TypeError` for an invalid `Date` and for an object that is not plain, such as a `Map`.
 * Stream names include the key, so changing its format would lose the stored streams.
 */
export function storageKey(id: unknown): string {
  const primitives: unknown = id instanceof ValueObject ? id.toPrimitives() : id;
  assertPlain(primitives);
  if (primitives instanceof Date) return `date:${primitives.toISOString()}`;
  if (typeof primitives === 'object' && primitives !== null) {
    return `object:${JSON.stringify(Object.entries(primitives).sort(byKey), sortKeys)}`;
  }
  return `${typeof primitives}:${String(primitives)}`;
}
