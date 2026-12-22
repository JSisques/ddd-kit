import { InvalidJsonException } from './invalid-json.exception.js';

type JsonContainer = Record<string, unknown> | unknown[];

interface IFrame {
  readonly source: JsonContainer;
  readonly copy: JsonContainer;
  readonly entries: readonly (readonly [string, unknown])[];
  next: number;
}

/** Arrays and plain objects, also those of another realm. A `Date` or a class instance is neither. */
const isContainer = (value: unknown): value is JsonContainer => {
  if (typeof value !== 'object' || value === null) return false;
  if (Array.isArray(value)) return true;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === null || Object.getPrototypeOf(prototype) === null;
};

const isScalar = (value: unknown): boolean =>
  value === null || typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value);

/**
 * Deep copy of a JSON object, frozen at every level. It walks with its own stack, because recursion would
 * overflow on deeply nested untrusted JSON. Throws `InvalidJsonException` on a circular reference
 * and on anything JSON cannot carry, which would fail or change when it is serialized. It stops at the
 * first value deeper than `maxDepth`: `{}` is 0 and `{ "a": 1 }` is 1.
 */
export function copyJson(
  root: Record<string, unknown>,
  maxDepth: number | undefined,
): Readonly<Record<string, unknown>> {
  if (maxDepth !== undefined && (!Number.isInteger(maxDepth) || maxDepth < 0)) {
    throw new InvalidJsonException('maxDepth must be a non-negative integer');
  }
  if (!isContainer(root)) throw new InvalidJsonException('Value must be a plain object');
  const frames: IFrame[] = [];
  const path = new Set<JsonContainer>();
  const open = (source: JsonContainer): JsonContainer => {
    if (path.has(source)) throw new InvalidJsonException('Value has a circular reference');
    path.add(source);
    const isArray = Array.isArray(source);
    const entries = isArray ? Array.from(source, (item, index) => [String(index), item] as const) : Object.entries(source);
    const copy: JsonContainer = isArray ? [] : {};
    frames.push({ source, copy, entries, next: 0 });
    return copy;
  };

  const result = open(root);
  for (let frame = frames.at(-1); frame !== undefined; frame = frames.at(-1)) {
    const entry = frame.entries[frame.next];
    if (entry === undefined) {
      Object.freeze(frame.copy);
      path.delete(frame.source);
      frames.pop();
      continue;
    }
    frame.next += 1;
    // The open frames are the levels above this value.
    if (maxDepth !== undefined && frames.length > maxDepth) {
      throw new InvalidJsonException(`JSON exceeds the maximum allowed depth (${maxDepth})`);
    }
    const [key, value] = entry;
    if (!isScalar(value) && !isContainer(value)) {
      throw new InvalidJsonException(
        `"${key}" is not a JSON value: it must be a string, finite number, boolean, null, array or plain object`,
      );
    }
    // Defined, not assigned: assigning an own `__proto__` key would change the prototype of the copy.
    Object.defineProperty(frame.copy, key, {
      value: isContainer(value) ? open(value) : value,
      enumerable: true,
    });
  }
  return result as Record<string, unknown>;
}
