# Feature: GraphQL subpath (#47)

Piece 5 of the *Edges: auth, headers, GraphQL and MCP* milestone (ADR-0021). Ship `@jsisques/ddd-kit/graphql` with Criteria and pagination inputs and a mapping from the kit's exceptions to GraphQL errors, with `graphql` as an optional peer dependency.

## Specs

S1: "`@jsisques/ddd-kit/graphql` with `Criteria` and pagination inputs."

S2: "Maps the kit's exceptions to GraphQL errors, using the status registry."

S3: "`graphql` is an optional peer dependency; the root import does not need it."

## Tasks

- T1 (S1, S2): Implement `src/graphql/` — pagination inputs over the kit's `Criteria`, and a mapper from the kit's exceptions to GraphQL errors driven by the transport status registry (`src/transport/errors/error-status-registry.ts`), with colocated vitest specs. Route: gentle-ai-worker. Commit: pending.
- T2 (S1, S3): Packaging — `./graphql` export in `package.json`, `graphql` as optional peer dependency plus devDependency, architecture test keeping core layers from importing the subpath (ADR-0021), README subpath documentation. Route: gentle-ai-worker. Commit: pending.

## Log

L1 (user request, verbatim): «Tenemos que hacer esta issue https://github.com/JSisques/ddd-kit/issues/47»

L2 (issue body, verbatim):
"Pieces 5 of the *Edges: auth, headers, GraphQL and MCP* milestone (ADR-0021).

## What
- `@jsisques/ddd-kit/graphql` with `Criteria` and pagination inputs.
- Maps the kit's exceptions to GraphQL errors, using the status registry.
- `graphql` is an optional peer dependency; the root import does not need it."

L3 (routing evidence): precedent `src/mcp/` (PR #84, tool-registry + server-bridge with colocated specs); `src/domain/querying/criteria/criteria.ts`; `src/transport/errors/error-status-registry.ts`; `tests/architecture/`; ADR-0021 requires an architecture test keeping core layers from importing either subpath.

Risk: item 5 (adds `graphql` as an optional peer dependency and a devDependency; install surface changes, but the peer is optional so root installs are unaffected)