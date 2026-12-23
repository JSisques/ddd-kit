# ADR-0025: An invalid MCP tool call says which fields are wrong

- **Status:** Accepted
- **Date:** 2026-12-23

## Decision

| What | Decision |
|------|----------|
| An `InvalidRequestException` below 500 | The JSON of the result adds its `issues` as `errors`: `{ code, status, message, errors }`, the member and shape of `toProblemDetails` and `toGraphQLError` |
| From 500 on, or any other error | Unchanged: `{ code, status, message }` |

This amends [ADR-0022](0022-mcp-tool-failures-are-results-that-hide-internals.md), which fixed the text to `{ code, status, message }`.

## Context

The model reads the result of a failed tool to correct its call, but an invalid request only told it how many problems there were ([#248](https://github.com/JSisques/ddd-kit/issues/248)). REST and GraphQL already send the issues.

## Consequences

- The `detail` of each issue, which comes from the application's schema, reaches the client and the model.
