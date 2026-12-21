# Add the MCP subpath (issue #48)

Piece 6 of the *Edges: auth, headers, GraphQL and MCP* milestone (ADR-0021): `@jsisques/ddd-kit/mcp` exposes a registry of MCP tools that dispatch commands and queries through the application buses. The MCP SDK is an optional peer; the root import installs nothing extra.
Branch: `feat/mcp-subpath-48`. Route: T1–T2 delegated writer (one behavior unit); T3 parent.

## Specs

S1 (issue JSisques/ddd-kit#48, verbatim):

> Piece 6 of the *Edges: auth, headers, GraphQL and MCP* milestone ([ADR-0021](https://github.com/JSisques/ddd-kit/blob/main/docs/decisions/0021-graphql-and-mcp-ship-as-subpaths-with-optional-peers.md)).
>
> ## What
>
> - `@jsisques/ddd-kit/mcp` with a registry of MCP tools that dispatch commands and queries through the buses.
> - The MCP SDK is an optional peer dependency; the root import does not need it.

S2 (ADR-0021, design authority quoted from `docs/decisions/0021-graphql-and-mcp-ship-as-subpaths-with-optional-peers.md`):

> | MCP | `@jsisques/ddd-kit/mcp`: a registry of MCP tools that dispatch commands and queries through the buses |
> | Dependencies | `graphql` and the MCP SDK are optional `peerDependencies`. Importing the root or any other subpath installs nothing more |
>
> ## Consequences
>
> - `package.json` gains two subpath exports and two optional peers.
> - The architecture test keeps the core layers from importing either subpath.

## Tasks

- T1 (S1, S2): done — implemented by writer (see L3). Implement `src/mcp/` — a tool registry bound to the application command and query buses that dispatches commands and queries, plus a bridge to register the tools on an MCP SDK server; colocated vitest specs, test-first (RED before GREEN). Route: writer.
- T2 (S1, S2): done — implemented by writer (see L3). Package wiring — `./mcp` subpath export in `package.json`, `@modelcontextprotocol/sdk` as optional `peerDependency` (+ `peerDependenciesMeta.optional`), architecture test keeping core layers from importing the mcp subpath, README section for the subpath. Route: writer (same unit of behavior as T1).
- T3 (S1): done — writer ran the full suite green and the parent spot-checked (see L3, L4). `pnpm check` green (typecheck, lint, vitest, build) and spot check of the writer's reported commands. Route: parent.

## Log

L1 (user, verbatim): "Tenemos que hacer esta issue https://github.com/JSisques/ddd-kit/issues/48"

L2 (parent setup): branch `feat/mcp-subpath-48` created; `@modelcontextprotocol/sdk@1.32.3` added as devDependency for local typecheck/tests (`pnpm add -D @modelcontextprotocol/sdk`, install verified). GraphQL subpath is a separate piece and is NOT part of this issue: only the `./mcp` export and the mcp peer are added here.

L3 (writer evidence): RED — `pnpm vitest run src/mcp tests/architecture/mcp.spec.ts` failed on missing modules (tool-registry, server-bridge) and missing `./mcp` export/peer; GREEN — 18/18 passed; PRESERVE — `pnpm test` 85 files / 825/825 passed; `pnpm typecheck`, `pnpm lint`, `pnpm build` all exit 0 (dist/mcp/index.{js,d.ts} emitted). Deviation: the bridge uses the low-level SDK `Server` (ListTools/CallTool handlers) instead of `McpServer`, because `McpServer.registerTool` only forwards `arguments` when a zod inputSchema is registered and zod is a forbidden non-hoisted transitive dep. Peer range `^1.32.3`.
L4 (parent spot check): `pnpm vitest run src/mcp tests/architecture/mcp.spec.ts` → 18/18 passed, exit 0; `git status` confined to allowed surfaces + the parent's pnpm-lock/devDep change.

Risk: item 5 (adds an optional peer dependency and a devDependency; install surface changes, but the peer is optional so root installs are unaffected)