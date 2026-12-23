type Scalar = string | number | boolean;

/**
 * What `toPrimitives()` may return: a scalar, a readonly array of scalars, or a flat record of scalars for
 * composite value objects. Declare composite primitives with a `type` alias; an `interface` has no index
 * signature and is rejected.
 */
export type ValueObjectPrimitives = Scalar | readonly Scalar[] | { readonly [key: string]: Scalar };

const isScalarArray = (primitives: ValueObjectPrimitives): primitives is readonly Scalar[] =>
  Array.isArray(primitives);

const isRecord = (primitives: ValueObjectPrimitives): primitives is { readonly [key: string]: Scalar } =>
  typeof primitives === 'object' && !Array.isArray(primitives);

/** `0` equals `-0`, which JSON writes as `0`, and `NaN` equals `NaN`. */
const scalarsEqual = (a: unknown, b: unknown): boolean => a === b || Object.is(a, b);

const primitivesEqual = (a: ValueObjectPrimitives, b: ValueObjectPrimitives): boolean => {
  if (isScalarArray(a) && isScalarArray(b)) {
    return a.length === b.length && a.every((value, index) => scalarsEqual(value, b[index]));
  }
  if (!isRecord(a) || !isRecord(b)) return scalarsEqual(a, b);
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => key in b && scalarsEqual(a[key], b[key]));
};

/** Copies dates, arrays and plain objects at any depth. Anything else, such as a `RegExp` or a function, is kept. */
const copyOptions = (options: unknown): unknown => {
  if (options instanceof Date) return new Date(options.getTime());
  if (Array.isArray(options)) return options.map(copyOptions);
  if (typeof options !== 'object' || options === null) return options;
  const prototype: unknown = Object.getPrototypeOf(options);
  if (prototype !== Object.prototype && prototype !== null) return options;
  return Object.fromEntries(Object.entries(options).map(([key, value]) => [key, copyOptions(value)]));
};

/**
 * Base for every value object. `validate()` is mandatory and runs on construction,
 * after `_value` and `options` are set, so it can read both.
 *
 * It runs inside `super()`, before the fields of the subclass get their values. A field such as `max = 3` is
 * still `undefined` there, so a check against it lets anything through. Put the rules in the options or in
 * `static` members.
 *
 * TypeScript compares types by structure, so two subclasses with the same members are the same type: an
 * `OrderId` accepts a `UserId`. Give each one a brand to keep them apart; it has no runtime cost:
 *
 * ```ts
 * class OrderId extends UuidValueObject {
 *   protected declare readonly brand: 'OrderId';
 * }
 * ```
 */
export abstract class ValueObject<TValue, TOptions = undefined> {
  protected readonly _value: TValue;
  protected readonly options: TOptions;

  /** The options are required unless `TOptions` includes `undefined`, as it does by default. */
  constructor(value: TValue, ...[options]: undefined extends TOptions ? [options?: TOptions] : [options: TOptions]) {
    this._value = value;
    // Copied, so changing them later does not change the rules.
    this.options = copyOptions(options) as TOptions;
    this.validate();
  }

  protected abstract validate(): void;

  abstract toPrimitives(): ValueObjectPrimitives;

  /** Same class and equal primitives (field by field for composite ones). Null-safe. */
  equals(other: ValueObject<unknown, unknown> | null | undefined): boolean {
    if (other === null || other === undefined) return false;
    if (other.constructor !== this.constructor) return false;
    return primitivesEqual(this.toPrimitives(), other.toPrimitives());
  }
}
