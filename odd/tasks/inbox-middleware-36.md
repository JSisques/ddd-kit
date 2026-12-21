# Inbox and duplicate-dropping middleware (issue #36)

Piece 7 of the *Reliable messaging* milestone (ADR-0016, `docs/decisions/0016-integration-events-travel-through-an-outbox-and-an-inbox.md`).
Issue: https://github.com/JSisques/ddd-kit/issues/36 — depends on #23 (bus middleware) and #17 (event envelope), both merged in `main`.

## Specs

User request verbatim (issue #36 body):

> Piece 7 of the *Reliable messaging* milestone (ADR-0016).
>
> ## What
>
> - An `IInbox` port that remembers processed `eventId`s, with an in-memory implementation.
> - An event-bus middleware that drops a message whose `eventId` was already processed.

- S1 (issue #36): "An `IInbox` port that remembers processed `eventId`s, with an in-memory implementation."
- S2 (issue #36): "An event-bus middleware that drops a message whose `eventId` was already processed."
- S3 (ADR-0016, Inbox row and Consequences): "An `IInbox` port remembers processed `eventId`s, and an event-bus middleware drops duplicates"; "The outbox removes the loss; at-least-once delivery brings duplicates, which the inbox removes."

## Design notes (orchestrator decisions; no document pins these)

- Port lives with the other messaging ports: `src/application/messages/inbox.ts`, exported via `src/application/index.ts`.
- `IInbox` behavior (naming left to the writer, behavior fixed): ask whether an `eventId` was already processed; mark an `eventId` as processed. Marking the same id twice must be idempotent. Do not add pruning/capacity semantics — none is specified.
- `InMemoryInbox` lives in `src/infrastructure/messaging/in-memory-inbox.ts`, following the `InMemoryOutbox`/`InMemoryDeadLetterQueue` file and test conventions.
- Middleware: follow the `IBusMiddleware` contract at `src/application/middleware/bus-middleware.ts:13` and the existing precedent `UnitOfWorkCommandBusMiddleware` (`src/infrastructure/persistence/unit-of-work-middleware.ts`); the chain itself is `src/infrastructure/buses/middleware-chain.ts`. The middleware drops integration-event messages whose `eventId` the inbox already recorded and must not invoke the next handler; otherwise it passes through. It marks the `eventId` as processed at the point the contract's dispatch semantics define "processed" (inspect how the bus reports handler success and pin that behavior in tests). Message identity is `IntegrationEvent.eventId` (`src/application/events/integration-event.ts:19`). If the bus envelope and the integration event expose different shapes for middleware dispatch, prefer whichever shape the existing bus middleware chain actually carries and record the decision in the Log.
- Test conventions: vitest, colocated `*.spec.ts`, spec per class, compile-time conformance line (`const inbox: IInbox = new InMemoryInbox();`), no real timers.
- New public files must be re-exported from `src/infrastructure/index.ts` (and `src/application/index.ts` for the port), following the existing `export * from './messaging/<file>.js'` pattern.
- Docs: update the pieces that enumerate messaging status — check `docs/glossary.md` (add an Inbox entry after the outbox entries) and `docs/features/messaging/README.md` (its "Not built yet" list likely still names the inbox/duplicate handling). Do not touch ADRs or ROADMAP.

## Tasks

- T1 (S1, S3): `IInbox` port + `InMemoryInbox` (remember processed ids, idempotent marking) + collocated spec. Route: writer. Commit: b05c5cd.
- T2 (S2, S3): duplicate-dropping event-bus middleware + collocated spec (duplicate dropped and handler not invoked; fresh message passes through; marking happens per dispatch semantics). Route: writer. Commit: b05c5cd.
- T3 (S1–S3): re-exports in layer index files; docs updates (glossary, messaging README); `pnpm check` green. Route: writer. Commit: b05c5cd.

Risk: none (purely additive: new port, implementation, middleware and re-exports; no shared code changed — the middleware is opt-in, no bus registers it by default). Slice note: single behavior (inbox + its middleware + docs) owned by one writer, mirroring the #35 unit.

## Log

- L1 (user, verbatim): "Tenemos que hacer esta issue https://github.com/JSisques/ddd-kit/issues/36"
- L2 (orchestrator check): dependencies #23 ("Run bus middleware on dispatch, ask and publish") and #17 ("Complete the domain event envelope and inject the clock") are both CLOSED. No inbox or duplicate-drop code exists in `src/` yet.
- L4 (orchestrator, verify): work unit committed as b05c5cd on `feat/inbox-middleware-36` (254 authored lines, 10 files). Spot check re-ran `pnpm check`: typecheck clean, eslint 0 warnings, vitest 73 files / 752 tests passed, build clean. RDD assess (baseRef origin/main, committedOnly): risk medium, reviewDue false (under_budget), no independent verifier (no high-risk item); writer self-verification stands. The L3 design decision is confirmed: the middleware carries a single `IntegrationEvent` per invocation (the batch chain's `next` closes over the original message, so per-event dropping is only possible on a per-event pipeline); marking happens after `next()` resolves, a failing handler leaves the id unmarked.
- L3 (writer, implementation): T1–T3 done. **Added**: `IInbox` port (`src/application/messages/inbox.ts`, methods `isProcessed(eventId)` / `markProcessed(eventId)`, idempotent marking, no pruning semantics), `InMemoryInbox` (`src/infrastructure/messaging/in-memory-inbox.ts`, set-backed) + collocated spec, `DuplicateDropEventBusMiddleware` (`src/infrastructure/messaging/duplicate-drop-middleware.ts`) + collocated spec, re-exports in both layer index files, Inbox glossary entry after the outbox entries, messaging README "Not built yet" updated to list the inbox and middleware as shipped. File names as proposed.
  **RED/GREEN evidence**: RED observed first — both specs failed to collect with `Cannot find module './in-memory-inbox.js'` / `'./duplicate-drop-middleware.js'` (2 files failed, no tests) before any implementation existed; after T1 files the inbox spec passed 5/5 while the middleware spec still failed on the missing module; after the middleware, 9/9 focused tests passed. **Design decision (message shape)**: the middleware carries a single `IntegrationEvent` per invocation, not the batch shape the event-bus middleware chain actually carries (`InMemoryEventBus.publish` runs middlewares over `readonly DomainEvent[]`). Reason: the chain's `next` takes no arguments and closes over the original message (`src/infrastructure/buses/middleware-chain.ts`), so a batch-carrying middleware could not drop individual events from what the handler sees; and no bus in the kit carries integration events (they cross boundaries through `IMessagePublisher`/`IMessageConsumer`). The middleware is opt-in and composes through `runWithMiddlewares` on a pipeline that delivers one event at a time; dedup identity is `IntegrationEvent.eventId` as pinned. **Design decision (marking point)**: `markProcessed` runs only after `next()` resolves — the bus reports handler success by resolution — so a failing handler propagates its error unchanged and leaves the id unmarked, letting a redelivery retry it; pinned in tests (duplicate dropped without invoking the handler; fresh message passes through, result propagates, marked after success; failure unmarked; second delivery runs the handler once).
  **`pnpm check`**: green — typecheck clean, eslint 0 warnings/0 errors, vitest 73 files / 752 tests passed, build clean. One lint fix during the run: the middleware spec's compile-time conformance const needed the repo's `it('implements the port')` test (as in `in-memory-outbox.spec.ts`) to avoid `no-unused-vars`.- L5 (native review, lineage review-ed0f36bc1a9b0c3e): approved and acknowledged (2 reviewers: resilience, reliability; all findings non-blocking/advisory). Follow-ups for later work, none blocking this candidate: (1) the drop guarantee holds only for sequential redeliveries — concurrent deliveries of the same `eventId` can both pass `isProcessed` before either marks (consider an in-flight claim or document the assumption); (2) the middleware is exercised only through `runWithMiddlewares` on a hand-built event, not on a real consumer delivery path, and the inbox failure paths (rejecting `isProcessed`/`markProcessed`) are untested; (3) `InMemoryInbox` never prunes — fine as a test/prototype adapter, a note for production use.
