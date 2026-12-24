---
title: MCP — overview
owner: Javier Plaza Sisqués
sources:
  - src/transport/mcp/**
  - package.json
  - tests/architecture/mcp.spec.ts
  - src/transport/validation/validate-input.ts
  - src/transport/querying/criteria-input.ts
  - tests/contracts/mcp-criteria.spec.ts
verified: c821ecc
status: current
---

# MCP

`@jsisques/ddd-kit/mcp` exposes an application's commands and queries as tools of a Model Context Protocol
(MCP) server. The application creates the MCP SDK `Server` with the `tools` capability and connects its
transport.

Main use cases:

- The application registers one tool per command or query it wants to expose.
- An MCP client lists the tools (`tools/list`) and calls one (`tools/call`), which reaches the
  [buses](../messaging/README.md).

## Entry point and peer dependency

The subpath resolves to `dist/transport/mcp/index.js` (`package.json` `exports`). Neither the root nor
`@jsisques/ddd-kit/transport` re-exports it.

`@modelcontextprotocol/sdk` is an optional peer dependency, `^1.32.3`, so only applications that import this
subpath need to install it ([ADR-0021](../../decisions/0021-graphql-and-mcp-ship-as-subpaths-with-optional-peers.md)).

`tests/architecture/mcp.spec.ts` keeps both boundaries: no source file outside `src/transport/mcp` imports the
SDK or this subpath, and the folder imports only the SDK, Node built-ins, its own files, `domain`,
`application` and `transport/errors`.

## Components (C4 level 3)

```mermaid
flowchart TB
    client["MCP client"]
    server["SDK Server (peer)"]
    subgraph mcp["transport/mcp (subpath)"]
        bridge["registerMcpTools"]
        reg["McpToolRegistry"]
        err["toMcpErrorResult"]
    end
    tool["IMcpTool (application)"]
    buses["ICommandBus / IQueryBus"]
    statuses["ErrorStatusRegistry"]

    client --> server
    bridge -->|sets request handlers| server
    bridge --> reg
    bridge --> err
    reg --> tool
    reg --> buses
    err --> statuses
```

| Component | Responsibility | Code |
|---|---|---|
| `IMcpTool` | A tool the application writes: name, description, optionally an input schema, how to build the command or query from the arguments, and optionally how to serialize the result | `src/transport/mcp/tool-registry.ts:IMcpTool` |
| `McpToolRegistry` | Holds the tools, rejects a blank or repeated name, and dispatches a `Command` to the command bus and anything else to the query bus | `src/transport/mcp/tool-registry.ts:McpToolRegistry` |
| `IMcpToolInfo` | What `list()` returns per tool: name, description and, when declared, input schema | `src/transport/mcp/tool-registry.ts:IMcpToolInfo` |
| `registerMcpTools` | Sets the `tools/list` and `tools/call` handlers on the SDK `Server`; without a status registry it uses the kit's own codes. An optional `onError` receives what a call threw | `src/transport/mcp/server-bridge.ts:registerMcpTools` |
| `toMcpErrorResult` | Maps a thrown value to a result with `isError: true` ([errors](../errors/README.md)) | `src/transport/mcp/mcp-error.ts:toMcpErrorResult` |

## Input

`tools/list` advertises the `inputSchema` of each tool, a JSON Schema with `type: 'object'` at its root. A tool
without one is announced as `{ type: 'object' }`, so a client learns nothing about its arguments beyond its
description. Neither the bridge nor the registry validates the arguments against the schema: `createMessage` receives them as
`unknown` (an empty object when the call has none) and has to check them itself. It may return the message or a
promise of it, which the registry awaits before dispatching, so it can use `validateInput`
(`src/transport/validation/validate-input.ts`):

```ts
createMessage: async (input) => new PlaceOrder((await validateInput(placeOrderSchema, input)).sku),
```

Invalid input then fails the call with `INVALID_REQUEST`, and nothing is dispatched. The result lists every
issue in `errors`, so the model can correct its call
([ADR-0025](../../decisions/0025-mcp-tool-failures-carry-the-invalid-fields.md)).

### List tools

A tool that lists read models takes filters, sorts and pagination as objects. `toCriteria`, from
`@jsisques/ddd-kit/transport`, turns them into a `Criteria` and does not need the `graphql` package
([querying](../querying/README.md)):

```ts
createMessage: async (input) =>
  new FindNotes(toCriteria(await validateInput(findNotesSchema, input), { fields, defaultPageSize: 20, maxPageSize: 100 })),
```

JSON sends dates as text, so declare their fields as `date` in the `FilterFieldRegistry`. A wrong argument is an
issue with its place in the input, such as `filters[0].value`. `tests/contracts/mcp-criteria.spec.ts` checks the
whole way from the arguments to the query handler.

## Identity of the client

`registerMcpTools` takes an optional fourth argument that builds the execution context of a call from the data the
SDK has about the request (`authInfo`, `sessionId`, `requestInfo`...), and returns it or a promise of it. The
registry passes it to the command or query bus, so handlers read its `userId` and `tenantId`. Without it the bus
derives the context, which has neither unless the call arrives while another message is being handled.

The context is built before `createMessage`. When building it throws, the call is answered like a tool failure and
the tool does not run. The kit verifies no token: the auth layer of the SDK, or the application, has to do it
before it fills `authInfo`.

## Logging the failures

The client sees only the message of an error below 500, and the bridge logs nothing. The optional fifth argument of
`registerMcpTools`, `onError(error, tool)`, receives the original error and the name of the tool, whether the handler,
the context factory, `createMessage` or `serializeResult` threw it. It gets every tool failure, those below 500
included, but not an unknown tool. The call does not wait for it, and what it throws or rejects with is ignored
([ADR-0031](../../decisions/0031-the-application-logs-the-errors-it-maps.md)).

## Depends on / used by

- Uses: the MCP SDK, the [command and query buses](../messaging/README.md), `IExecutionContext`, and
  `ErrorStatusRegistry` from `transport`.
- Used by: applications that serve MCP.

## See also

[Flows](flows.md) · [Errors](../errors/README.md) · [GraphQL](../graphql/README.md) · ADRs:
[0021](../../decisions/0021-graphql-and-mcp-ship-as-subpaths-with-optional-peers.md) (subpaths and optional peers),
[0022](../../decisions/0022-mcp-tool-failures-are-results-that-hide-internals.md) (tool failures),
[0025](../../decisions/0025-mcp-tool-failures-carry-the-invalid-fields.md) (invalid fields),
[0031](../../decisions/0031-the-application-logs-the-errors-it-maps.md) (who logs the errors)

## Open questions

None.
