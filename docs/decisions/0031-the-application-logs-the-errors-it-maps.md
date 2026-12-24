# ADR-0031: The application logs the errors the kit maps

- **Status:** Accepted
- **Date:** 2026-12-24

## Decision

| Edge | Who logs the original error |
|------|----------|
| REST and GraphQL | The application, where it catches the error and calls `toProblemDetails` or `toGraphQLError`. The mappings do not log |
| MCP | The application, in the optional `onError(error, tool)` of `registerMcpTools`. It receives every tool failure, whatever its status, but not an unknown tool |

This amends [ADR-0022](0022-mcp-tool-failures-are-results-that-hide-internals.md), which left each tool to record the errors of its own `createMessage` and `serializeResult`.

## Context

From 500 on the client gets a generic message, so an error nobody logs leaves no trace of its cause. With REST and GraphQL the application already holds the error. `registerMcpTools` catches it itself, and a bus middleware sees only the errors of a handler, not those of `createContext`, `createMessage` or `serializeResult`.

- **Mappings that take an `ILogger`:** they would mix mapping with logging, and record twice what the application already logs.
- **The error in the entry of `ObservabilityBusMiddleware`:** it does not see what fails outside the bus, and the error can carry private data.

## Consequences

- An application that does not log loses the cause of a 500.
- `onError` never changes the answer: the call does not wait for it, and what it throws or rejects with is ignored.
- An application that logs in both `onError` and a bus middleware records the error of a handler twice.
