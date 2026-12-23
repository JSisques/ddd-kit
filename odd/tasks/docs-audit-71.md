# Documentation audit (issue #71)

Bring the README, the roadmap and `docs/` in line with the code at `0d96693`.
Branch: `docs/audit-71`. Only documentation changes; no source code.

## Specs

- S1 (issue #71, scope 1): "Cross-check `README.md` layer tables and examples against the current exports in `src/`." Acceptance: "The README layer tables cover every exported area of the shipped layers."
- S2 (issue #71, scope 2): "Reconcile `ROADMAP.md` tables with merged issues and milestones; remove or mark done what already shipped." Acceptance: "ROADMAP pending items are all genuinely unmerged."
- S3 (issue #71, scope 3): "Audit `docs/` (architecture C4 pages, ADRs, `docs/features/*`, `docs/glossary.md`, `docs/operations/*`) against the code and the ADRs they describe; update what is stale." Acceptance: "No documentation statement contradicts the current code or the merged history."
- S4 (issue #71, scope 4): "Keep every documented example compiling against the real API (names, signatures, typed `CODE`/`EVENT_NAME` patterns)."
- S5 (docs conventions): each audited document with front matter ends with `verified: 0d96693` and `status: current`. One fact in one place; topic ownership is S6 of `docs-update-sync.md`. An accepted ADR is not rewritten: report the contradiction. Read the code before writing about it. Edit only what is wrong or missing, keep what is true, and do not pad.

## Tasks

- T1 (S3-S5) `docs/features/aggregates-and-events/*`, `docs/features/observability/*`. Route: worker. Done.
- T2 (S3-S5) `docs/features/messaging/*`, `docs/features/request-state/*`. Route: worker. Done.
- T3 (S3-S5) `docs/features/querying/*`, `docs/features/graphql/*`, `docs/features/mcp/*`. Route: worker. Done.
- T4 (S3-S5) `docs/features/value-objects/*`, `docs/features/resilience/*`. Route: worker. Done.
- T5 (S3-S5) `docs/features/errors/*`, `docs/operations/errors.md`. Route: worker. Done.
- T6 (S1, S2, S4) `README.md`, `ROADMAP.md`. Route: inline. Done.
- T7 (S3-S5) `docs/architecture/*`, `docs/glossary.md`, `docs/README.md`, `docs/operations/local-setup.md`, `docs/operations/release-and-publish.md`, consistency of the ADRs. Route: inline. Done.
- T8 (S3-S5) Close-out: docs-check, links, compiled examples. Route: inline. Done.

## Log

- L1 (user, verbatim): "Haz la issue 71 en un worktree propio, cuando acabes crea pr mergea y haz limpieza"
- L2 (evidence): every task done. docs-check leaves only the missing front matter of `docs/decisions` (L3 of `docs-update-sync.md`). 426 links and every cited `src/` and `tests/` path resolve, `mermaid.parse` accepts the 43 diagrams, and every example compiles against the build, except the README one that says it does not.
- L3 (evidence): the text of the accepted ADRs still differs from the code in these points, left as they are: ADR-0008 says `presentation` throws `TypeError` on an invalid page, but `Criteria` throws `RangeError` first; ADR-0013 says each value object extends its matching base, but most extend `ValueObject`; ADR-0015 says a state-stored aggregate goes through a mapper, but `InMemoryWriteRepository` takes `toSnapshot` and `fromSnapshot`; ADR-0021 calls its peers the first runtime dependencies, but `uuid` came before.
- L4 (evidence): read in the code, not reproduced and not fixed here: `toPagination` accepts an integer above `Number.MAX_SAFE_INTEGER`, so `toCriteria` throws a native `RangeError` that is answered as a 500; `toProblemDetailsErrorFromGraphQL` throws `URIError` when a `path` holds a lone surrogate.
