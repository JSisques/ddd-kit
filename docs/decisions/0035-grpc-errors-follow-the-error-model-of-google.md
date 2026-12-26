# ADR-0035: gRPC errors follow the error model of Google

- **Status:** Accepted
- **Date:** 2026-12-26

## Decision

| What | Decision |
|------|----------|
| API | `@jsisques/ddd-kit/grpc`: `toGrpcError(error, registry, options)` returns the `code` and `details` of the status, and `statusDetails` |
| gRPC code | It comes from the status of the `ErrorStatusRegistry`, with the table of the [README](../../README.md#grpc) |
| 409 | `ABORTED`, because the conflicts of the kit can be tried again |
| Another code | `options.codes` gives an exception its own gRPC code, such as `ALREADY_EXISTS`. The status still decides what is hidden |
| Code of the kit | The `reason` of a `google.rpc.ErrorInfo`. `options.domain` says which service owns it |
| `errors` | A `google.rpc.BadRequest`. The `field` of each violation is the `pointer` or the `parameter`, unchanged, and its `reason` is the `code` |
| How they travel | A `google.rpc.Status` in the trailing metadata `grpc-status-details-bin` |
| Dependencies | None. The kit writes the numbers of the codes and encodes the protobuf itself |

## Context

`apps/api` of JSisques/scaffold will serve gRPC to other services, and the codes of gRPC are a closed list ([#475](https://github.com/JSisques/ddd-kit/issues/475)). Two errors can have the same one, so the client also needs the code of the kit.

- **Metadata of the kit, such as `x-error-code`:** simpler, but only our clients would read it. gRPC is for services that may not be written in TypeScript.
- **A protobuf library:** three small messages that only have to be written do not justify a dependency.
- **A second registry for the gRPC codes:** each context would have to register every exception twice.

## Consequences

- The application puts `statusDetails` in the metadata itself, because the kit does not know the `Metadata` class of `@grpc/grpc-js`.
- An exception answered with 500 or more hides its message also when the context chose its gRPC code.
- Metadata has a size limit, set by each client and server. An invalid request with too many problems exceeds it, and the client gets the error of its library instead. Limit the length of the lists in the schema of the request.
- The `reason` of a violation is the code of the schema library when the application does not map it, such as `too_small`. Google asks for capital letters there.
