# ADR-0033: The server must set its page size limits

- **Status:** Accepted
- **Date:** 2026-12-24

## Decision

| Function | `defaultPageSize` and `maxPageSize` |
|----------|-------------------------------------|
| `parseCriteria`, `toCriteria`, `toPagination` | Required |
| `queryStringToCriteria` | Optional |

A list that really has no limit says so with `maxPageSize: Infinity`.

This amends [ADR-0008](0008-criteria-in-the-query-string-uses-brackets.md), where both were optional everywhere.

## Context

Without `maxPageSize`, a caller could ask for a page of any size. Without `defaultPageSize`, a request with no pagination got every match on one page. One forgotten line compiled, passed the tests that ask for a normal page, and was found in production ([#465](https://github.com/JSisques/ddd-kit/issues/465)). It is the same hole that [ADR-0030](0030-graphql-criteria-need-a-field-registry.md) closed for `fields`.

`queryStringToCriteria` protects nothing: a browser reads its own URL with it, the server decides, and a frontend may not know the limits.

- **A default maximum in the kit:** a hidden limit, which changes the behavior without a compile error.
- **Throwing at run time:** found later than a compile error, with nothing gained.
- **A lint rule:** sees one file, so it cannot check imported options, and protects only the projects that use it.

## Consequences

- Only types change: a call without the two options stops compiling, and the compiler shows where.
- `IParseCriteriaOptions` is now the options of the server, exported from `transport`. Those of `queryStringToCriteria`, exported from `presentation`, are `IQueryStringToCriteriaOptions`.
- The kit still has no limits of its own: each context has to say them.
- `Criteria.pagination` can still be `null`, for the queries the application builds itself.
