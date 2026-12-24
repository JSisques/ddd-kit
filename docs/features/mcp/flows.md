---
title: MCP — flows
owner: Javier Plaza Sisqués
sources:
  - src/transport/mcp/**
verified: 0d96693
status: current
---

# Flows

## tools/call

```mermaid
sequenceDiagram
    autonumber
    participant C as MCP client
    participant B as registerMcpTools handler
    participant R as McpToolRegistry
    participant T as IMcpTool
    participant Bus as Command or query bus

    C->>B: tools/call (name, arguments)
    B->>R: has(name)
    alt unknown tool
        R-->>B: false
        B-->>C: JSON-RPC error -32602 "Unknown tool"
    else registered tool
        R-->>B: true
        opt a context factory was given
            B->>B: createContext(extra), a throw skips the tool
        end
        B->>R: dispatch(name, arguments, context)
        R->>T: createMessage(arguments)
        T-->>R: command or query, or a promise of it
        R->>Bus: dispatch or ask (message, context)
        alt success
            Bus-->>R: result
            R->>R: serialize (tool serializer or JSON)
            R-->>B: text
            B-->>C: result with text content
        else the tool fails
            Bus-->>R: throws
            R-->>B: error propagates
            opt onError was given
                B->>B: onError(error, name)
            end
            B->>B: toMcpErrorResult(error, statuses)
            B-->>C: result with isError true
        end
    end
```

- An unknown tool touches neither bus. It is a protocol error, so the client's `callTool` rejects.
- A failing tool is a normal result, so `callTool` resolves and the caller has to check `isError`
  ([ADR-0022](../../decisions/0022-mcp-tool-failures-are-results-that-hide-internals.md)). What the text
  content carries and hides is in [errors](../errors/README.md).
- The same path covers an error thrown by the context factory, `createMessage` or `serializeResult`. When `serializeResult` throws,
  the command has already run, although the client sees a failure.
- The bridge does not log what it hides: pass `onError` to record it
  ([how it works](README.md#logging-the-failures)). A [bus middleware](../messaging/README.md) sees only a handler's
  error, not one from the context factory, `createMessage` or `serializeResult`.
- The bridge adds no retry and no deduplication: each `tools/call` of a registered tool builds a new message.

## See also

[Overview](README.md)
