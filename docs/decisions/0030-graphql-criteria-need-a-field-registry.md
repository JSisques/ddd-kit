# ADR-0030: The GraphQL criteria input needs a field registry

- **Status:** Accepted
- **Date:** 2026-12-24

## Decision

`toCriteria` takes the options of `parseCriteria`, and `fields`, a `FilterFieldRegistry`, is required. A field or an operator the registry does not allow is one more issue of the `InvalidRequestException`, with the code `UNKNOWN_FIELD` or `OPERATOR_NOT_ALLOWED`.

## Context

`parseCriteria` already required the registry. `toCriteria` did not check fields, and left the application to call `FilterFieldRegistry.assertAllowed` on the result. A resolver that forgot it let a client filter and sort by any field, and so guess the value of one that is never returned.

- **Leaving it as it was:** the check depends on remembering it.
- **An optional `fields`:** breaks nobody, but can still be forgotten.

## Consequences

- It is a breaking change: every call to `toCriteria` must pass `fields`, and the later call to `assertAllowed` is no longer needed.
- A wrong field now arrives as `INVALID_REQUEST` together with the other problems, not alone as `INVALID_FILTER_FIELD`.
