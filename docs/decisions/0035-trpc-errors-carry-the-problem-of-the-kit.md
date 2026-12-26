# ADR-0035: A tRPC error carries the problem of the kit

- **Status:** Accepted
- **Date:** 2026-12-26

## Decision

| What | Decision |
|------|----------|
| Subpath | `@jsisques/ddd-kit/trpc`, with `@trpc/server` `^11.4.0` as an optional peer. It extends [ADR-0021](0021-graphql-and-mcp-ship-as-subpaths-with-optional-peers.md) |
| API | `trpcErrorFormatter(registry)` for `initTRPC.create`, and `toTRPCError(error, registry)` for code that needs the mapped error |
| tRPC code | The one of the registry status. A 4xx without one is `BAD_REQUEST`; a 5xx is `SERVICE_UNAVAILABLE`, `GATEWAY_TIMEOUT` or `INTERNAL_SERVER_ERROR` |
| Kit code | `data.problem`: `{ code, status, errors }`. The HTTP status of the answer is the one of the kit |
| Rejected input | `INVALID_REQUEST` with one problem per issue of the schema. Without issues, one problem with a generic message |
| `TRPCError` | Keeps its code, unless it is the wrapper tRPC puts around what a procedure or an input parser threw |
| From 500 on | Generic message and no stack |
| Stack below 500 | The one tRPC adds in development, unless the message was replaced: a stack repeats it |
| Client | `toProblemDetailsErrorFromTRPC(body, status)` in `presentation`, which imports no tRPC package |

## Context

tRPC has a closed list of codes, so without the kit each application would write its own table and a client would get different errors on each transport ([#474](https://github.com/JSisques/ddd-kit/issues/474)).

- **Only the code of tRPC:** a client could not tell a `NOTE_NOT_FOUND` from another 404, or show an error in its field.
- **`data.code`, as the GraphQL extensions:** tRPC already uses it.
- **Calling `toTRPCError` in each procedure:** one forgotten call would answer a 500. The formatter sees every error.
- **In nestjs-kit:** the table is the same without NestJS, and the front end needs the other half.

## Consequences

- `package.json` gains a subpath export and an optional peer.
- tRPC wraps a thrown error and keeps its message, and the kit recognizes the wrapper by that. A `TRPCError` with a `cause`, no message of its own and the code `INTERNAL_SERVER_ERROR` or `BAD_REQUEST` is mapped by its cause.
- `onError` receives the error of tRPC, not the mapped one: the original is its `cause`.
- The status titles moved to `application`, so that the client gives the `title` of REST.
