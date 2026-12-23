---
title: Value objects — data model
owner: Javier Plaza Sisqués
sources:
  - src/domain/value-objects/**
verified: 0d96693
status: current
---

# Data model

A library feature with no database. The code for each row is in `src/domain/value-objects/<name>/`; the
[overview](README.md) describes the base class. A rejected value or option throws the exception whose code is in
the table.

## Primitive value objects

Input is stored as given, except that `UuidValueObject` lowercases it.

| Value object | Options | Accepts | `toPrimitives()` | Code |
|---|---|---|---|---|
| `StringValueObject` | `minLength?`, `maxLength?`, `pattern?` | A string within the lengths (non-negative integers, min not above max) that matches `pattern` | the string | `INVALID_STRING` |
| `NumberValueObject` | `min?`, `max?`, `integer?` | A finite number within the finite, inclusive bounds; an integer if `integer` is `true` | the number | `INVALID_NUMBER` |
| `BooleanValueObject` | none | A boolean | the boolean | `INVALID_BOOLEAN` |
| `DateValueObject` | `min?`, `max?` | A valid `Date` within the inclusive bounds. Copied on the way in and out | ISO 8601 string | `INVALID_DATE` |
| `EnumValueObject<T>` | `values` (required, non-empty, unique) | One of `values` | the value | `INVALID_ENUM` |
| `UuidValueObject` | `version?` (1 to 8) | RFC 9562 text form with version 1 to 8 and variant `8`-`b`, in either case; the given version if set. The nil UUID is rejected | the string in lowercase | `INVALID_UUID` |

## Web and file value objects

Each takes one string and returns the normalized string. Input of any other type, `null` and
`undefined` included, fails with the typed exception.

| Value object | Normalization | Accepts | Code |
|---|---|---|---|
| `EmailValueObject` | lowercase, trim | A practical RFC 5322 pattern; at most 254 characters, local part at most 64. No dot at the start or the end of the local part, nor two in a row. The domain needs no dot (`root@localhost`) | `INVALID_EMAIL` |
| `UrlValueObject` | trim | An absolute `http://` or `https://` URL that `new URL()` accepts, without whitespace. Stored as written ([ADR-0027](../../decisions/0027-a-url-value-object-holds-a-valid-http-url.md)) | `INVALID_URL` |
| `SlugValueObject` | trim | Lowercase letters and digits joined by single hyphens; at most 100 characters | `INVALID_SLUG` |
| `LocaleValueObject` | trim, language lowercase, region uppercase | Two-letter language with an optional two-letter or three-digit region (`en`, `en-US`, `es-419`), both named by the runtime's `Intl`. This includes `ZZ` ("Unknown Region") | `INVALID_LOCALE` |
| `TimezoneValueObject` | trim | 2 to 50 characters, segments starting with a capital, a zone or alias the runtime's `Intl` knows. Offsets such as `+01:00` are rejected. The case is checked, except in an alias: `US/PACIFIC` is accepted | `INVALID_TIMEZONE` |
| `IpValueObject` | trim; IPv6 to its canonical form ([RFC 5952](https://www.rfc-editor.org/rfc/rfc5952)): `2001:DB8:0:0:0:0:0:1` becomes `2001:db8::1` | IPv4 without leading zeros, or IPv6 with at most one `::` and an optional IPv4 tail. No zone id (`%eth0`) | `INVALID_IP` |
| `PhoneValueObject` | remove spaces, `.`, `-` and parentheses | `+`, then 7 to 15 digits, the first not `0`. A number without `+`, with a trunk `(0)` or with letters is rejected ([ADR-0026](../../decisions/0026-a-phone-number-needs-its-country-code.md)) | `INVALID_PHONE` |
| `PhoneCodeValueObject` | remove spaces, `.`, `-` and parentheses, prepend `+` if missing | A dialing code from the fixed list in the class, with the `+1XXX` codes of the Caribbean and Pacific territories | `INVALID_PHONE_CODE` |
| `FilenameValueObject` | trim | 1 to 255 characters, not `.` or `..`, no `/`, `\` or characters `\x00` to `\x1f` | `INVALID_FILENAME` |
| `MimeTypeValueObject` | trim, lowercase | `type/subtype`, at most 255 characters, no parameters | `INVALID_MIME_TYPE` |

`FilenameValueObject.getExtension()` returns the lowercased extension without the dot, or `''`.
`MimeTypeValueObject` has `getType()` and `getSubtype()`.

Locale and timezone results depend on the ICU data of the runtime. Zones are kept as written, so two names of one zone
are not equal. An IPv4-mapped address (`::ffff:192.168.1.1`) keeps its dotted tail and is not equal to the IPv4 address
([ADR-0023](../../decisions/0023-locale-timezone-and-ip-follow-their-standards.md)).

## Numbers and measures

Length units are `MILLIMETER`, `CENTIMETER`, `METER`, `INCH` and `FOOT`, case-sensitive
(`length-unit/length-units.constants.ts:LENGTH_UNITS`). The kit does not convert between them.

| Value object | Input and options | Accepts | `toPrimitives()` | Code |
|---|---|---|---|---|
| `NumericRangeValueObject` | `{ min, max }` | Finite numbers, `min <= max`. Copied on the way in and frozen | `{ min, max }` | `INVALID_NUMERIC_RANGE` |
| `DimensionsValueObject` | `{ length, width, height, unit }`; `min?`, `max?`, `allowDecimals?`, `precision?` | A length unit and three finite numbers above 0, within `min`/`max`; integers if `allowDecimals` is `false`; at most `precision` decimals. Copied on the way in and frozen. The bounds must be finite, `min <= max`, and `precision` a non-negative integer | `{ length, width, height, unit }` | `INVALID_DIMENSIONS` |
| `LengthUnitValueObject` | a string | A length unit | the unit | `INVALID_LENGTH_UNIT` |
| `VectorValueObject` | `number[]`; `dimensions?` | A non-empty array of finite numbers, of length `dimensions` if set. Copied on the way in and out | array of numbers | `INVALID_VECTOR` |

`precision` counts the decimal places of the shortest form of the number, also in exponent notation: `1e-7` has 7.

`DimensionsValueObject` computes volume, base, surface and lateral areas, longest and shortest side and `isCube()`.
`VectorValueObject` computes magnitude, normalization, dot product, Euclidean distance and cosine similarity.
Mixed dimensions, or a zero vector where it cannot be used, throw `INVALID_VECTOR`. `normalize()` returns a vector
without options.

## Formats

| Value object | Normalization | Accepts | `toPrimitives()` | Code |
|---|---|---|---|---|
| `ColorValueObject` | trim, lowercase | `#rgb`, `#rrggbb`, `rgb(r,g,b)` with integers from 0 to 255, `hsl(h,s%,l%)` with integers up to 360 and 100, or one of 14 named colors | the string | `INVALID_COLOR` |
| `HexValueObject` | lowercase (no trim) | One or more hex digits, without `#` or `0x` | the string | `INVALID_HEX` |
| `JsonValueObject` | parses a string; `undefined` or `null` becomes `{}` | A JSON object, not an array or primitive, that passes the options below. Every value in it must be a string, finite number, boolean, `null`, array or plain object: `undefined`, `NaN`, a `Date`, a class instance or a circular reference is rejected. Copied on the way in and frozen at every level | compact JSON string, keys sorted | `INVALID_JSON` |

`ColorValueObject.toHex()`, `toRgb()` and `toHsl()` return named colors unchanged.
`HexValueObject.toNumber()` parses base 16 and throws `INVALID_HEX` above `Number.MAX_SAFE_INTEGER`;
`toBigInt()` has no limit.

`JsonValueObject` options:

| Option | Rule |
|---|---|
| `allowEmpty` | `{}` is accepted unless this is `false` |
| `maxDepth` | Maximum nesting, a non-negative integer. The check stops at the first value that is too deep; `{}` is 0, `{ "a": 1 }` is 1, arrays count as a level |
| `requiredKeys` | Top-level keys that must exist. Only own keys count, here and in every method, so `toString` is not found unless the JSON has it |
| `allowedKeys` | No other top-level key may exist |
| `schema` | Each key must exist and match its type: `'array'`, or a `typeof` name. `'object'` matches neither `null` nor arrays |

`getOrDefault()` returns the default for a missing key, and a stored `null` as it is.

`setNested` follows a path into an array by the index of an existing item, and throws when there is no such item.
An own `__proto__` key, as `JSON.parse` creates, stays a normal key and never changes a prototype.

Its methods that derive a new object (`merge`, `pick`, `omit`, `transform`, `filter`, `setNested`, `clone`) keep
the options and validate again, so they can throw. Equality ignores the order of the keys, but not the order
of the items of an array. `toString()` keeps the order of the keys.

## Open questions

None beyond those in the [overview](README.md).
