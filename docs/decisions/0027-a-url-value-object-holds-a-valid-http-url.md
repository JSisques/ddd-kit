# ADR-0027: A URL value object holds a valid http or https URL

- **Status:** Accepted
- **Date:** 2026-12-23

## Decision

| What | Rule |
|------|------|
| Spaces around the URL | Trimmed |
| Scheme | `http://` or `https://`, in either case |
| The rest | The standard `URL` parser accepts it, and it has no whitespace |
| Stored form | As written, without normalizing it |

This amends [ADR-0013](0013-the-kit-ports-the-value-objects-of-nestjs-kit.md) for `UrlValueObject`.

## Context

The rule ported from nestjs-kit only checked that the text starts with `http` ([#271](https://github.com/JSisques/ddd-kit/issues/271)). It accepted `httpfoo`, `http://` and `https://a b`, which `new URL()` rejects, and rejected the valid `HTTP://EXAMPLE.COM`. The `URL` parser alone is too tolerant for a value that is stored as written: it drops line breaks, encodes spaces and reads `https:example.com` as `https://example.com`.

## Consequences

- `new URL(value)` never throws for the value of a `UrlValueObject`.
- Two spellings of one URL are different values: `http://example.com` and `http://example.com/` are not equal. Storing the normalized form would change the values applications already store.
- A malformed value that was accepted before is now rejected, also when it comes from stored data.
