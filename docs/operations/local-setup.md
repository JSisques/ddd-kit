---
title: Local setup
owner: Javier Plaza Sisqués
sources:
  - package.json
  - pnpm-workspace.yaml
  - tsconfig.json
  - tsconfig.build.json
  - vitest.config.ts
  - eslint.config.js
  - .github/workflows/ci.yml
verified: c821ecc
status: current
---

# Local setup

## Prerequisites

| Tool | Version | Source |
|---|---|---|
| Node.js | `^20.19.0 \|\| ^22.13.0 \|\| >=24` (CI uses 26, and the lowest version of each line) | `package.json:engines`, `.github/workflows/ci.yml` |
| pnpm | `12.30.1` | `package.json:packageManager` |

## Install and check

```sh
pnpm install
pnpm check
```

`pnpm check` is what CI runs (`.github/workflows/ci.yml`). It chains the scripts below in order and stops at the first failure.

CI also runs it in the `check-node` job, on Node 20.19.0, 22.13.0 and 24.0.0: the lowest version of each line in `engines`. Change its matrix when `engines` changes.

It runs in the `check-graphql-16` job too, once with `graphql` 16.9.0 (the lower bound of the peer range) and once with the latest 16.x; the `check` job uses the installed 17.x. To reproduce it, run `pnpm add -D graphql@16.9.0` and `pnpm check`, then restore `package.json` and `pnpm-lock.yaml`.

The `ci-ok` job passes only when all of these jobs pass, and it is the one the branch protection of `main` requires. Add every new job of `ci.yml` to its `needs`. CodeQL runs in its own workflow and is required apart.

| Script | Command | Does |
|---|---|---|
| `typecheck` | `tsc -p tsconfig.json --noEmit` | Type-checks `src`, `tests` and `vitest.config.ts` |
| `lint` | `eslint . --max-warnings=0` | Lints with `@jsisques/eslint-config` (`library` layout); any warning fails |
| `test` | `vitest run` | Runs every test once |
| `build` | `tsc -p tsconfig.build.json` | Compiles `src` (without specs) to `dist` |
| `check` | `pnpm typecheck && pnpm lint && pnpm test && pnpm build` | All of the above |

`build` does not empty `dist` first, so after renaming or deleting a source file remove `dist` before building.

`prepack` runs `build`, so `npm pack` and `npm publish` always build before packing (`package.json:scripts`).

## Tests

`vitest.config.ts` includes `src/**/*.spec.ts` and `tests/**/*.spec.ts`.

| Folder | Holds |
|---|---|
| `src/**/*.spec.ts` | Unit tests next to the code they cover |
| `tests/architecture/` | The layer dependency rule and the isolation of the `mcp`, `graphql`, `grpc` and `trpc` subpaths, see [layers](../architecture/c4-containers.md#dependency-rule) |
| `tests/contracts/` | Wire contracts: Problem Details, GraphQL errors, tRPC errors, the `Criteria` query string, the result types of messages, the HTTP statuses of the resilience errors and the gRPC code of every exception |

## TypeScript

`tsconfig.json` targets ES2023 with `NodeNext` modules and `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and `verbatimModuleSyntax` on. Relative imports therefore end in `.js` (see any `src/*/index.ts`). `tsconfig.build.json` extends it, keeps only `src` and excludes specs.

`pnpm-workspace.yaml` exempts `@jsisques/eslint-config` 0.2.0 and 0.4.0 from pnpm's `minimumReleaseAge`.

> Inferred: the exemption lets the repository use those freshly published config versions before the minimum release age passes.
