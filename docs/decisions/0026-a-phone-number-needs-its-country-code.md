# ADR-0026: A phone number needs its country code, and only separators are removed

- **Status:** Accepted
- **Date:** 2026-12-23

## Decision

| Input | Rule |
|-------|------|
| `+` | Mandatory. A number without it is rejected |
| Spaces, `.`, `-` and parentheses | Removed |
| `(0)`, the trunk prefix | Rejected |
| Letters and anything else | Rejected |

This amends [ADR-0013](0013-the-kit-ports-the-value-objects-of-nestjs-kit.md) for `PhoneValueObject`. The stored form and the length, 7 to 15 digits, do not change.

## Context

The rule ported from nestjs-kit removed every character that was not a digit or `+`, and added the `+` when it was missing. So it stored a different number instead of rejecting the input ([#263](https://github.com/JSisques/ddd-kit/issues/263)): `+34 600 123 456 ext 12` became `+3460012345612`, and the Spanish number `600123456` became `+600123456`, a number in Malaysia. The kit cannot guess the country, so the owner chose to require the `+` (2026-12-23).

## Consequences

- An application that takes national numbers has to add the country code before it builds the value object.
- A number that is dialed with a trunk `0` has to be written without it: `+44 20 7946 0958`. Only the form `(0)` is detected. `+44 (020) 7946 0958` is stored with its `0`, because the kit does not know which countries keep it, as Italy does (`+39 06`).
- Every value already stored by the value object is still valid, because it starts with `+` and has only digits.
