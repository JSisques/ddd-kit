---
title: Errors — components
owner: Javier Plaza Sisqués
sources:
  - src/**/*.exception.ts
  - src/application/errors/**
  - src/application/validation/**
  - src/application/querying/criteria-issue-code.constants.ts
  - src/infrastructure/resilience/circuit-breaker.ts
  - src/infrastructure/resilience/timeout.ts
  - src/transport/errors/**
  - src/transport/validation/**
  - src/transport/graphql/graphql-error.ts
  - src/transport/grpc/**
  - src/transport/mcp/mcp-error.ts
  - src/transport/mcp/server-bridge.ts
  - src/transport/trpc/**
  - src/presentation/errors/**
verified: a171d69
status: current
---

# Errors

How a failure travels from the code that raises it to the user: a typed exception with a stable `code` ([ADR-0003](../../decisions/0003-handlers-fail-with-typed-exceptions.md)), mapped in `transport` to an [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457) Problem Details body ([ADR-0005](../../decisions/0005-errors-are-rfc-9457-problem-details.md)) whose status comes from a registry ([ADR-0006](../../decisions/0006-http-status-comes-from-a-per-context-registry.md)), and read back in `presentation` as a `ProblemDetailsError` ([ADR-0009](../../decisions/0009-presentation-ships-errors-pagination-and-request-state.md)). The full list of codes and their statuses is in the [error catalog](../../operations/errors.md).

Main use cases:

- A value object or a repository fails with a `DomainException` subclass carrying its `CODE`.
- A bus or a handler fails with an `ApplicationException` subclass.
- A command converts its input with `convertFields` and fails with every field a value object rejected ([ADR-0034](../../decisions/0034-a-command-says-which-fields-of-its-input-are-wrong.md)).
- `transport` validates a request with `validateInput` and answers 400 with every failing field.
- `transport` turns anything thrown into a Problem Details body with `toProblemDetails`.
- `toGraphQLError` maps anything thrown to a `GraphQLError` with `code` and `status` extensions.
- `registerMcpTools` turns the failure of an MCP tool into a result with `isError: true` that follows the same rules ([ADR-0022](../../decisions/0022-mcp-tool-failures-are-results-that-hide-internals.md), [ADR-0025](../../decisions/0025-mcp-tool-failures-carry-the-invalid-fields.md)).
- `toGrpcError` maps anything thrown to the status of a gRPC call ([ADR-0035](../../decisions/0035-grpc-errors-follow-the-error-model-of-google.md)).
- `trpcErrorFormatter` writes the kit `code`, `status` and `errors` in `data.problem` of a tRPC error ([ADR-0036](../../decisions/0036-trpc-errors-carry-the-problem-of-the-kit.md)).
- A client turns a REST, GraphQL or tRPC error response into a `ProblemDetailsError`, grouped per field for forms.

## Components (C4 level 3)

```mermaid
flowchart TB
    subgraph domain["domain"]
        de["DomainException (abstract)"]
        vo["Invalid*Exception, FieldIsRequiredException,<br/>InvalidFilterFieldException, VersionConflictException"]
        vo --> de
    end
    subgraph application["application"]
        ae["ApplicationException (abstract)"]
        mr["MessageRejectedException,<br/>MessageInProgressException"]
        mr --> ae
        ire["InvalidRequestException"]
        cf["convertFields, convertItems"]
        ire --> ae
        cf -->|"throws"| ire
    end
    subgraph infra["infrastructure"]
        hs["Handler*, UnitOfWorkNotActive,<br/>CircuitOpen and Timeout exceptions"]
    end
    subgraph transport["transport"]
        ue["UnauthenticatedException,<br/>ForbiddenException,<br/>IdempotencyKeyReusedException"]
        vi["validateInput + Standard Schema"]
        esr["ErrorStatusRegistry"]
        pd["toProblemDetails,<br/>PROBLEM_JSON_MEDIA_TYPE"]
        gql["toGraphQLError (graphql subpath)"]
        mcp["toMcpErrorResult (mcp subpath)"]
        grpc["toGrpcError (grpc subpath)"]
        trpc["toTRPCError (trpc subpath)"]
        ue --> ae
        vi -->|"throws"| ire
        pd -->|"statusOf(code)"| esr
        gql -->|"statusOf(code)"| esr
        mcp -->|"statusOf(code)"| esr
        grpc -->|"uses"| pd
        trpc -->|"statusOf(code)"| esr
    end
    hs --> ae
    subgraph presentation["presentation"]
        pde["ProblemDetailsError"]
        tpe["toProblemDetailsError"]
        tpg["toProblemDetailsErrorFromGraphQL"]
        tpe --> pde
        tpg --> pde
        tpt["toProblemDetailsErrorFromTRPC"]
        tpt --> pde
    end
    pd -->|"RFC 9457 body"| tpe
    gql -->|"errors[] body"| tpg
    trpc -->|"data.problem body"| tpt
```

| Component | Responsibility | Code |
|---|---|---|
| `DomainException<TCode>` | Abstract base of every domain failure: a typed `code`, an optional `cause`, `name` set to the subclass. No HTTP knowledge | `src/domain/value-objects/domain.exception.ts` |
| `ApplicationException<TCode>` | Same shape for application failures (a missing handler, a forbidden use case) | `src/application/exceptions/application.exception.ts` |
| `ErrorStatusRegistry` | Maps an exception `code` to an HTTP status (400-599). Starts with the kit's codes; a context adds or overrides | `src/transport/errors/error-status-registry.ts` |
| Infrastructure exceptions | `ApplicationException` subclasses for bus wiring, unit of work, circuit breaker and timeout; see the [error catalog](../../operations/errors.md) | `src/infrastructure/buses/`, `persistence/`, `resilience/` |
| `InvalidRequestException` | An `ApplicationException` carrying every problem of a request as `issues` (`detail`, `pointer`, `parameter`, `code`). `transport` exports it too | `src/application/exceptions/invalid-request.exception.ts` |
| `convertFields`, `convertItems` | Convert the fields of the input of a command, or the items of a list, and throw one `InvalidRequestException` with a problem per `DomainException` | `src/application/validation/convert-fields.ts` |
| `UnauthenticatedException` | An `ApplicationException` for a missing or rejected token, answered as 401. Its message is fixed; the reason stays in `cause` | `src/transport/auth/unauthenticated.exception.ts` |
| `ForbiddenException` | An `ApplicationException` for a denied permission, answered as 403. Its message is fixed; the reason stays in `cause` | `src/transport/auth/forbidden.exception.ts` |
| `IdempotencyKeyReusedException` | An `ApplicationException` for an `Idempotency-Key` sent again with another payload, answered as 422 ([messaging](../messaging/README.md)) | `src/transport/idempotency/idempotency-key-reused.exception.ts` |
| `validateInput` | Runs any [Standard Schema](https://standardschema.dev/) v1 schema (sync or async); on issues, throws `InvalidRequestException` with a JSON Pointer per field and, when known, a `code` | `src/transport/validation/validate-input.ts` |
| `toProblemDetails` | Builds the RFC 9457 body (`IProblemDetails`) from anything thrown | `src/transport/errors/problem-details.ts` |
| `PROBLEM_JSON_MEDIA_TYPE` | `application/problem+json`, the media type to send | `src/transport/errors/problem-json-media-type.constants.ts` |
| `toGraphQLError` | The GraphQL counterpart of `toProblemDetails` | `src/transport/graphql/graphql-error.ts` |
| `toMcpErrorResult` | The MCP counterpart, used by `registerMcpTools`; internal, not exported by the subpath | `src/transport/mcp/mcp-error.ts`, `server-bridge.ts` |
| `toGrpcError` | The gRPC counterpart: a gRPC code, a message and the error model of Google in protobuf | `src/transport/grpc/grpc-error.ts`, `status-details.ts` |
| `toTRPCError`, `trpcErrorFormatter` | The tRPC counterpart | `src/transport/trpc/trpc-error.ts` |
| `toProblemDetailsErrorFromTRPC` | Reads a parsed tRPC error body into the same `ProblemDetailsError` | `src/presentation/errors/trpc-response-error.ts` |
| `toProblemDetailsErrorFromGraphQL` | Reads a parsed GraphQL error body into the same `ProblemDetailsError` | `src/presentation/errors/graphql-response-error.ts` |
| `toProblemDetailsError` | Reads a parsed error body into a `ProblemDetailsError`; anything without a string `code` becomes `UNKNOWN_ERROR` | `src/presentation/errors/problem-details-error.ts` |
| `ProblemDetailsError` | An `Error` with `code`, `issues`, `fieldErrors` (per field, for forms) and `formErrors`, plus `fieldIssues` and `formIssues` with the whole problems | `src/presentation/errors/problem-details-error.ts` |

## The static CODE pattern

Both bases take their code as a type argument, and each subclass declares it once:

```ts
export class InvalidUuidException extends DomainException<typeof InvalidUuidException.CODE> {
  static readonly CODE = 'INVALID_UUID';
  constructor(reason: string) {
    super(InvalidUuidException.CODE, `Invalid UUID: ${reason}`);
  }
}
```

(`src/domain/value-objects/uuid/invalid-uuid.exception.ts`.) So `error.code` is typed as the literal `'INVALID_UUID'` and callers compare against `InvalidUuidException.CODE` instead of a string (README, "Domain"). The base constructor sets `this.name` from `new.target.name` and forwards `options.cause` to `Error`. The set of codes stays open: every bounded context adds its own.

> Inferred: the kit keeps no central list of codes on purpose; only the HTTP statuses are centralised, in `ErrorStatusRegistry` ([ADR-0006](../../decisions/0006-http-status-comes-from-a-per-context-registry.md)).

## Problem Details body

`toProblemDetails(error, { registry, instance?, typeFor? })` returns an `IProblemDetails`:

| Member | Rule | Code |
|---|---|---|
| `status` | `registry.statusOf(code)` for a `DomainException`/`ApplicationException`; `500` for anything else | `problem-details.ts:toProblemDetails` |
| `code` | The exception `code`, or `INTERNAL_ERROR` for anything else thrown | `internal-error-code.constants.ts:INTERNAL_ERROR_CODE` |
| `title` | Status phrase from a fixed table (`Bad Request`, `Conflict`, ...); `HTTP <status>` when the status is not in the table | `src/application/errors/status-title.ts:statusTitle` |
| `detail` | The exception message below 500; `An unexpected error occurred.` from 500 on, so internals do not leak | `problem-details.ts` |
| `type` | `typeFor?.(code)` when given, else `about:blank` | `problem-details.ts` |
| `instance` | Included only when provided, usually the request path | `problem-details.ts` |
| `errors` | Only for `InvalidRequestException`: its `issues`, below 500 only | `problem-details.ts` |

`ErrorStatusRegistry.register(code, status)` throws a `RangeError` when the status is not an integer in 400-599; an unregistered code answers 500 with its message hidden (`src/transport/errors/problem-details.spec.ts`).

> Inferred: the `typeFor` hook exists so each context can publish a documentation URI per code; the kit ships no such mapping.

## Validation

`validateInput(schema, input)` awaits `schema['~standard'].validate(input)` and returns the typed output (`StandardOutput<TSchema>`), or throws `InvalidRequestException` with one issue per schema issue: `pointer` is `#` when the issue has no path, otherwise `#/` plus each key RFC 6901-escaped (`~0`, `~1`) and percent-encoded, with a lone surrogate replaced by U+FFFD (`src/application/validation/json-pointer.ts:toPointer`). The schema types are a copy of the [Standard Schema](https://standardschema.dev/) v1 spec, so the kit has no runtime dependency on a validator (`src/application/validation/standard-schema.ts`). Domain rules are still checked later by the value objects ([ADR-0007](../../decisions/0007-input-is-validated-through-standard-schema.md)).

`convertFields(input, converters)` reports those domain rules with the same shape. It runs the function of each field, collects what each `DomainException` says, and throws one `InvalidRequestException` when there is any problem. A nested conversion, with `convertFields` or `convertItems`, adds its path: `#/author/email`, `#/tags/1`. An error that is not a `DomainException` is thrown at once, without the problems found before it. A command shows how to use it in the [README](../../../README.md#application).

An exception thrown outside the conversion, such as a business rule in an aggregate, keeps its own `code` and has no `errors`.

### Codes of the problems

Each problem in `errors` can have a `code` that says which rule failed, so a client can translate it ([ADR-0029](../../decisions/0029-each-problem-of-an-invalid-request-has-a-code.md)). It is optional and always a string. It is not the `code` of the response, which stays `INVALID_REQUEST`. Which codes a client can expect depends on who found the problem:

| Problem found by | `code` |
|---|---|
| `validateInput` with Zod | The one of the Zod issue, such as `invalid_type` or `too_small` |
| `validateInput` with ArkType | The one of the ArkType error, such as `required` or `minLength` |
| `validateInput` with Valibot | None, unless `codeOf: (issue) => issue.type` is given; then `min_length`, for example |
| `validateInput` with `codeOf` | The string `codeOf` returns; none when it returns anything else |
| `convertFields`, `convertItems` | The one of the `DomainException`, such as `INVALID_STRING` |
| `parseCriteria`, `toCriteria`, `toPagination` | Always one of the kit, listed below |
| An `InvalidRequestException` the application throws | The one it gives |

Without `codeOf` the codes belong to the schema library and can change with it. Map them to codes of your own when clients you do not control depend on them:

```ts
const codes: Record<string, string> = { too_small: 'TOO_SHORT', invalid_type: 'WRONG_TYPE' };

await validateInput(schema, request.body, { codeOf: (issue) => codes[String(issue.code)] });
```

The values of the rule, such as a minimum length, are not sent: only `detail` has them.

The kit owns the codes of a wrong filter, sort or page. They are in `CRITERIA_ISSUE_CODE` (`src/application/querying/criteria-issue-code.constants.ts`), exported with the type `CriteriaIssueCode` from `transport` and `presentation`, and `queryStringToCriteria` sets them on its issues too:

| `code` | Problem | Reported for |
|---|---|---|
| `MALFORMED_FILTER` | A filter key that is not `filter[<field>][<operator>]` | Query string |
| `UNKNOWN_OPERATOR` | An operator the kit does not have | Both |
| `UNKNOWN_SORT_DIRECTION` | A sort direction other than `asc` and `desc` | Structured arguments |
| `UNKNOWN_FIELD` | A field the `FilterFieldRegistry` does not have, in a filter or in a sort | Both |
| `OPERATOR_NOT_ALLOWED` | An operator the registry does not allow on the field | Both |
| `REPEATED_PARAMETER` | `sort`, or a filter other than `in`, given more than once | Query string |
| `EMPTY_SORT_FIELD` | An empty field in `sort` | Query string |
| `IN_NOT_ALLOWED` | `in` on a date or boolean field | Both |
| `NOT_A_NUMBER` | A filter value that is not a finite number | Both |
| `NOT_A_BOOLEAN` | A filter value that is not `true` or `false` | Both |
| `NOT_A_DATE` | A filter value that is not a valid date, or is outside the years 0001 to 9999 | Both |
| `NUL_NOT_ALLOWED` | A filter text with a NUL character | Both |
| `MUST_NOT_BE_NULL` | A `null` filter or sort in the list | Structured arguments |
| `VALUE_REQUIRED` | A filter without a value | Structured arguments |
| `LIST_REQUIRED` | `in` with a single value | Structured arguments |
| `LIST_NOT_ALLOWED` | A list with an operator other than `in` | Structured arguments |
| `INVALID_LIST_ITEM` | An item of `in` that is not a string or a number | Structured arguments |
| `INVALID_VALUE` | A value that is not a string, number, boolean, date or `null` | Structured arguments |
| `NOT_A_POSITIVE_INTEGER` | `page` or `pageSize` is not a positive integer | Both |
| `NUMBER_TOO_LARGE` | `page` or `pageSize` is above the largest safe integer | Both |
| `PAGE_SIZE_REQUIRED` | `page` without `pageSize`, and no default. Only `queryStringToCriteria` reports it: on the server the default is required | Query string |
| `PAGE_SIZE_ABOVE_LIMIT` | `pageSize` is above `maxPageSize` | Both |

Use them as translation keys. With `Record<CriteriaIssueCode, string>`, TypeScript tells you which ones are missing:

```ts
const translations: Record<CriteriaIssueCode, string> = {
  [CRITERIA_ISSUE_CODE.NOT_A_NUMBER]: 'Escribe un número',
  // ...one per code
};
```

## GraphQL, MCP, gRPC and tRPC

All these edges take the status from an `ErrorStatusRegistry`, keep the exception message below 500, send `An unexpected error occurred.` from 500 on, and report anything that is not a kit exception as `INTERNAL_ERROR` with 500. The subpaths and their optional peers are described in [graphql](../graphql/README.md), [mcp](../mcp/README.md) and [trpc](../trpc/README.md).

| Edge | Shape | Invalid request issues | Code |
|---|---|---|---|
| GraphQL | `GraphQLError` with `extensions: { code, status }` | `extensions.errors`, below 500 only | `graphql-error.ts:toGraphQLError` |
| MCP | Tool result with `isError: true`; one text content holding the JSON of `{ code, status, message }` | `errors` in that JSON, below 500 only | `mcp-error.ts:toMcpErrorResult` |
| gRPC | `code` and `details` of the status, and `statusDetails`: a `google.rpc.Status` with the exception `code` as the `reason` of an `ErrorInfo` | The `BadRequest` of `statusDetails`, below 500 only | `grpc-error.ts:toGrpcError` |
| tRPC | `TRPCError` whose answer has `data.problem`: `{ code, status }`, with the status also as the HTTP status | `data.problem.errors`, below 500 only | `trpc-error.ts:toTRPCError`, `trpcErrorFormatter` |

`toGraphQLError` also has these rules:

- An error graphql-js wrapped is mapped from its innermost original error and keeps its path and locations.
- What a custom scalar's `parseValue` or `parseLiteral` throws, for a variable or a literal, is the client's mistake: graphql-js wraps it with document nodes and no `path`. Unless it is a kit exception or a `GraphQLError`, it becomes `INVALID_REQUEST` with a generic message, so the thrown message stays on the server. An error with a `path` (a resolver, `serialize`, `subscribe`), or with no document node, is still a server error.
- A `GraphQLError` that wraps no other kind of error is returned unchanged. Its message reaches the client, and the kit adds no `code` or `status`.
- The mapped error keeps the source as a non-enumerable `cause` for server logs, and leaves `originalError` undefined so GraphQL Yoga and Envelop do not mask it.

On tRPC:

- What tRPC wraps (the thrown error of a procedure or of an input parser) is mapped by that error.
- An input a schema rejects becomes `INVALID_REQUEST` with one problem per issue. Any other error of an input parser becomes `INVALID_REQUEST` with a generic message.
- Any other `TRPCError` keeps its code, which is also the problem `code` (`INTERNAL_ERROR` for `INTERNAL_SERVER_ERROR`).
- The stack tRPC adds in development is removed from 500 on and when the message is replaced, since a stack repeats it.

On MCP, an unknown tool is not a tool result: the server answers the JSON-RPC error `-32602`. What the optional `createContext` of `registerMcpTools` throws is answered like a tool failure, and the tool does not run. `registerMcpTools` defaults to `new ErrorStatusRegistry()`, so pass your own to register the codes of your contexts.

The gRPC code comes from the status, with the table of the [README](../../../README.md#grpc), or from the `codes` of the context. `tests/contracts/grpc-codes.spec.ts` lists the one of every exception of the kit, so a new exception fails it until someone chooses. In a violation of the `BadRequest`, `field` is the `pointer` or the `parameter`, `description` is the `detail` and `reason` is the `code`.

### Logging what the client does not see

None of the mappings logs: the application does, with its own logger or the `ILogger` port ([observability](../observability/README.md)), or the cause of a 500 is lost ([ADR-0031](../../decisions/0031-the-application-logs-the-errors-it-maps.md)).

| Edge | Where the application has the original error |
|---|---|
| REST | Where it catches, before `toProblemDetails(error)` |
| GraphQL | Where it catches, before `toGraphQLError(error)`, or in the `cause` of the result |
| gRPC | Where it catches, before `toGrpcError(error)` |
| MCP | In the `onError(error, tool)` it passes to `registerMcpTools`, because the bridge catches the error itself |
| tRPC | In the `onError` of the tRPC adapter, as `error.cause` |

## Client side

`toProblemDetailsError(body, responseStatus)` reads the parsed JSON body: a body with a string `code` becomes a `ProblemDetailsError`; anything else becomes code `UNKNOWN_ERROR` with the response status. It groups the `errors` issues by field: `parameter` wins, else the pointer becomes a dotted path (`#/items/0/sku` -> `items.0.sku`, `#` -> empty, so the issue goes to `formErrors`) (`problem-details-error.ts:fieldOfPointer`). Malformed entries of `errors` are skipped. `fieldErrors` has no prototype, so any field name, `constructor` and `__proto__` included, is an ordinary key; it has no `Object` methods, so read it with `Object.keys`, `Object.entries` or `Object.hasOwn`. `fieldIssues` and `formIssues` group the same problems in the same order, but keep each one whole, with its `code`; `fieldIssues` has no prototype either. A `code` that is not a string is ignored, and a problem without one still has its `detail` to show.

`toProblemDetailsErrorFromTRPC(body, responseStatus)` takes `code`, `status` and `errors` from `error.data.problem`, `detail` from `error.message` and the `title` REST gives that status, so the result equals the REST one. Without a string `data.problem.code`, as in a batch array or the answer of another server, the result is `UNKNOWN_ERROR` (`trpc-response-error.ts`; contract test `tests/contracts/trpc-error.spec.ts`).

`toProblemDetailsErrorFromGraphQL(body, responseStatus)` takes `code`, `status` and `detail` from the first error of the `errors` array, with `title` `Error` and `type` `about:blank`. Its `issues` are `extensions.errors` followed by the remaining GraphQL errors, whose response `path` becomes the field; those have no `code`. Without a string `extensions.code` on the first error the result is `UNKNOWN_ERROR` (`graphql-response-error.ts`; contract test `tests/contracts/graphql-error.spec.ts`).

The contract test `tests/contracts/problem-details.spec.ts` round-trips a thrown exception through JSON and back, since `transport` and `presentation` cannot import each other.

## Depends on / used by

- Uses: the Standard Schema types copied in `src/application/validation/standard-schema.ts`; the optional peers `graphql`, `@modelcontextprotocol/sdk` and `@trpc/server`, only in their subpaths.
- Used by: query parsing and structured criteria inputs, which raise `InvalidRequestException` ([querying](../querying/README.md)).
- Used by: every bounded context (value objects, handlers, and the HTTP framework glue of each application, which sends the body).

## See also

[Flows](flows.md) · [Error catalog](../../operations/errors.md) · [Resilience](../resilience/README.md) · [Observability](../observability/README.md) · ADRs: [0003](../../decisions/0003-handlers-fail-with-typed-exceptions.md), [0005](../../decisions/0005-errors-are-rfc-9457-problem-details.md), [0006](../../decisions/0006-http-status-comes-from-a-per-context-registry.md), [0007](../../decisions/0007-input-is-validated-through-standard-schema.md), [0009](../../decisions/0009-presentation-ships-errors-pagination-and-request-state.md), [0022](../../decisions/0022-mcp-tool-failures-are-results-that-hide-internals.md), [0025](../../decisions/0025-mcp-tool-failures-carry-the-invalid-fields.md), [0029](../../decisions/0029-each-problem-of-an-invalid-request-has-a-code.md), [0031](../../decisions/0031-the-application-logs-the-errors-it-maps.md), [0034](../../decisions/0034-a-command-says-which-fields-of-its-input-are-wrong.md), [0035](../../decisions/0035-grpc-errors-follow-the-error-model-of-google.md), [0036](../../decisions/0036-trpc-errors-carry-the-problem-of-the-kit.md)

No `data.md` or `states.md`: exceptions are thrown and discarded, they are not persisted and have no lifecycle.

## Open questions

- Should a context publish a `type` URI per code through `typeFor`, and if so under what convention? `TBD (owner: Javier Plaza Sisqués)`