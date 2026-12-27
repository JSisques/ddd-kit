---
title: Value objects — overview
owner: Javier Plaza Sisqués
sources:
  - src/domain/value-objects/**
  - src/domain/builders/builder.ts
  - src/infrastructure/repositories/storage-key.ts
verified: 0d96693
status: current
---

# Value objects

The kit's [value object](../../glossary.md) base, the value objects built on it and the exceptions they throw.
Applications use them to type entity ids and constrained fields. Each one validates on construction, and two are
equal when they have the same class and the same primitives. The primitives group came first; the web, file,
number, measure and format groups are ported from nestjs-kit
([ADR-0013](../../decisions/0013-the-kit-ports-the-value-objects-of-nestjs-kit.md), which leaves out the password).

[Data model](data.md) lists what each value object accepts, how it normalizes input and what it returns.

## Components (C4 level 3)

```mermaid
flowchart TB
    base["ValueObject"]
    prim["Primitives"]
    web["Web and files"]
    meas["Numbers and measures"]
    fmt["Formats"]
    exc["DomainException and subclasses"]
    uuid["generateUuidV7, generateUuidV5"]

    prim -->|extends| base
    web -->|extends| base
    meas -->|extends| base
    fmt -->|extends| base
    base -.->|validate throws| exc
```

| Component | Responsibility | Code |
|---|---|---|
| `ValueObject<TValue, TOptions>` | Base class. Runs the subclass's `validate()` after setting the value and options, and compares by primitives. The constructor requires the options unless `TOptions` includes `undefined`, as it does by default, and copies them, with their dates and arrays | `src/domain/value-objects/value-object.ts` |
| Primitives | String, number, boolean, date, enum and UUID, configured with options | `src/domain/value-objects/{string,number,boolean,date,enum,uuid}` |
| Web and files | Email, URL, slug, locale, timezone, IP, phone, phone code, file name, MIME type | `src/domain/value-objects/{email,url,slug,locale,timezone,ip,phone,phone-code,filename,mime-type}` |
| Numbers and measures | Numeric range, dimensions, length unit, vector | `src/domain/value-objects/{numeric-range,dimensions,length-unit,vector}` |
| Formats | Color (with hex, RGB and HSL conversion), hex string, JSON object | `src/domain/value-objects/{color,hex,json}` |
| `DomainException<TCode>` | Base of every domain failure: a `code` and an optional `cause`. Each subclass declares `static readonly CODE`, so callers compare against it | `src/domain/value-objects/domain.exception.ts` |
| `FieldIsRequiredException` | `FIELD_IS_REQUIRED`. Thrown by the builders, not by a value object | `src/domain/value-objects/field-is-required.exception.ts`, `src/domain/builders/builder.ts` |
| `generateUuidV7` | Time-ordered UUID (RFC 9562 v7). A function, not a value object | `src/domain/value-objects/uuid/generate-uuid-v7.ts` |
| `generateUuidV5` | The same UUID (RFC 9562 v5) for the same namespace and name; a namespace that `UuidValueObject` rejects throws `InvalidUuidException`. Not for secrets: whoever knows the namespace and the name can calculate the id. A function, not a value object | `src/domain/value-objects/uuid/generate-uuid-v5.ts` |

`LengthUnitValueObject` extends `EnumValueObject`. Every other value object extends `ValueObject` directly.

## Rules of a subclass

`validate()` runs inside `super()`, before the fields of the subclass get their values. Put its rules in the options or
in `static` members, never in instance fields:

```ts
class ShortName extends ValueObject<string> {
  private static readonly MAX_LENGTH = 3;
  // max = 3; is still undefined when validate() runs, so `length > this.max` would accept any text

  protected validate(): void {
    if (this._value.length > ShortName.MAX_LENGTH) throw new InvalidShortNameException();
  }

  toPrimitives(): string {
    return this._value;
  }
}
```

## Equality

`ValueObject.equals` is false for `null`, `undefined` or another class. Otherwise it compares `toPrimitives()`:
directly for a scalar or `null`, element by element for an array and key by key for a record, at any depth. `0` equals
`-0`, which becomes `0` in JSON, and `NaN` equals `NaN`. So a composite can have an optional field (`string | null`) and
contain other composites or lists of them. `JsonValueObject` returns a string.

`equals` tells classes apart at runtime, but the compiler does not: two subclasses with the same members are the same
type. Give each id class a brand, `protected declare readonly brand: 'OrderId';`, so that passing a `UserId` where
an `OrderId` is expected does not compile.

## Depends on / used by

- Uses the `uuid` package (`generateUuidV7` and `generateUuidV5` only) and the runtime's `Intl` (locale and timezone) and `URL` parser
  (URL).
- Used by entities and aggregates as their id type ([aggregates and events](../aggregates-and-events/README.md)).
  The in-memory repositories key ids by their primitives (`src/infrastructure/repositories/storage-key.ts`).
- The HTTP status of each exception code belongs to [errors](../errors/README.md).

## Open questions

None.

## See also

[Data model](data.md) ·
ADRs: [0013](../../decisions/0013-the-kit-ports-the-value-objects-of-nestjs-kit.md) (ported value objects),
[0023](../../decisions/0023-locale-timezone-and-ip-follow-their-standards.md) (locale, timezone and IP)
