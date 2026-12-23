# ADR-0013: The kit ports the value objects of nestjs-kit, except the password

- **Status:** Accepted, amended by [ADR-0023](0023-locale-timezone-and-ip-follow-their-standards.md), [ADR-0026](0026-a-phone-number-needs-its-country-code.md) and [ADR-0027](0027-a-url-value-object-holds-a-valid-http-url.md)
- **Date:** 2026-12-14

## Decision

| Group | Value objects |
|-------|---------------|
| Web | email, url, slug, locale, timezone, ip, phone, phone code |
| Files | filename, mime type |
| Numbers and measures | numeric range, dimensions, length unit, vector |
| Format | color, hex, json |
| Not ported | password |

Each one follows the existing pattern: it extends the matching base value object and throws its own `Invalid*Exception` with a `static readonly CODE`.

## Context

The kit had six base value objects; `sisques-labs/nestjs-kit` has these besides. The owner chose every group but the password (2026-12-14): a password inside a domain value object ends up in the aggregate and its events, so hashing belongs to an application port.

## Consequences

- One rule departs from nestjs-kit after the port: `JsonValueObject` compares without regard to the order of the keys, and `toPrimitives()` returns them sorted. nestjs-kit compared the text, so a value reloaded from a store that reorders keys, such as Postgres `jsonb`, was different from the original ([#288](https://github.com/JSisques/ddd-kit/issues/288)).
- Each value object comes from nestjs-kit's rules, with no NestJS or class-validator dependency.
- The kit registers the HTTP status of each new exception code, as it does for the existing ones ([ADR-0006](0006-http-status-comes-from-a-per-context-registry.md)).
