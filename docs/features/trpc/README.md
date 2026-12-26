---
title: tRPC — overview
owner: Javier Plaza Sisqués
sources:
  - src/transport/trpc/**
  - src/presentation/errors/trpc-response-error.ts
  - package.json
  - tests/architecture/trpc.spec.ts
  - tests/contracts/trpc-error.spec.ts
verified: 88501ab
status: current
---

# tRPC

`@jsisques/ddd-kit/trpc` maps the kit's exceptions to tRPC errors. It ships no router, procedures or server.

## Entry point and peer dependency

The subpath resolves to `dist/transport/trpc/index.js` (`package.json` `exports`). Neither the root nor
`@jsisques/ddd-kit/transport` re-exports it.

`@trpc/server` is an optional peer dependency, `^11.4.0`, so only applications that import this subpath need to
install it ([ADR-0036](../../decisions/0036-trpc-errors-carry-the-problem-of-the-kit.md)).

`tests/architecture/trpc.spec.ts` keeps both boundaries: no source file outside `src/transport/trpc` imports
`@trpc/server` or this subpath, and the folder imports only `@trpc/server`, Node built-ins, its own files and the
`domain`, `application` and `transport` layers. No source file imports `@trpc/client`.

## Components

| Component | Responsibility | Code |
|---|---|---|
| `trpcErrorFormatter` | The `errorFormatter` of `initTRPC.create`: the tRPC code, the HTTP status of the kit and `data.problem` | `src/transport/trpc/trpc-error.ts` |
| `toTRPCError` | Maps a thrown value to a `TRPCError`, for a middleware or a caller of `createCaller` | `src/transport/trpc/trpc-error.ts` |
| `ITRPCProblem` | `data.problem`: `code`, `status` and, for an invalid request, `errors` | `src/transport/trpc/trpc-error.ts` |
| `toProblemDetailsErrorFromTRPC` | The client side, exported by `presentation` | `src/presentation/errors/trpc-response-error.ts` |

The mapping rules are in [errors](../errors/README.md#graphql-mcp-grpc-and-trpc) and the flow in
[flows](../errors/flows.md#trpc-procedure).

## Depends on / used by

- Uses: `@trpc/server`, the kit's exception base classes and, from `transport`, `toProblemDetails`,
  `ErrorStatusRegistry` and the conversion of schema issues that `validateInput` uses.
- Used by: the application's tRPC router. `tests/contracts/trpc-error.spec.ts` keeps it in step with the client.

## See also

[Errors](../errors/README.md) · [GraphQL](../graphql/README.md) · [MCP](../mcp/README.md) · ADRs:
[0021](../../decisions/0021-graphql-and-mcp-ship-as-subpaths-with-optional-peers.md) (subpaths and optional peers),
[0036](../../decisions/0036-trpc-errors-carry-the-problem-of-the-kit.md) (tRPC errors)
