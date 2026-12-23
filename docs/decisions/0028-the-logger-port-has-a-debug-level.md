# ADR-0028: The logger port has a debug level

- **Status:** Accepted
- **Date:** 2026-12-23

## Decision

`ILogger` takes four levels: `debug`, `info`, `warn` and `error`. It has no `trace` and no `fatal`.

## Context

[ADR-0018](0018-observability-goes-through-logger-and-metrics-ports.md) shipped the port with `info`, `warn` and `error`. Application code could not record diagnostic detail through it: it had to write it as `info`, or call the logging library directly.

- **`trace`:** overlaps with `debug`, and every call would have to choose between them.
- **`fatal`:** says that the process is going down, which the start-up code of the application knows and a handler does not.

## Consequences

- An implementation of `ILogger` that lists every level, such as a `Record<LogLevel, ...>`, stops compiling until it adds `debug`. Callers do not change.
- `ConsoleLogger` writes `debug` with `console.debug` and does not filter by level, so Node.js always prints those entries. A real logger filters them.
