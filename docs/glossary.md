---
title: Glossary
owner: Javier Plaza Sisqués
sources:
  - src/domain/**
  - src/application/**
  - src/infrastructure/**
  - src/transport/**
  - src/presentation/**
verified: 2f6b8e1
status: current
---

# Glossary

Terms as the kit uses them. Other documents link here instead of redefining them.

## Domain

| Term | Meaning | Not to be confused with | In code |
|---|---|---|---|
| Entity | Object defined by its identity: same class and equal id means the same entity, whatever its other state; equality is null-safe | Value object (equal by value) | `src/domain/entity/entity.ts:Entity` |
| Aggregate root | Entity that guards a consistency boundary: adds an optimistic-locking `version` and a private buffer of recorded domain events | Entity (its base class, [ADR-0012](decisions/0012-entities-event-envelope-and-an-injected-clock.md)) | `src/domain/aggregate-root/aggregate-root.ts:AggregateRoot` |
| Event buffer | The domain events an aggregate recorded and has not handed over yet; read with `peekDomainEvents`, emptied with `clearDomainEvents` once the repository published, stored or staged them | The event bus, which delivers them | `src/domain/aggregate-root/aggregate-root.ts` |
| Domain event | Fact recorded by an aggregate: an envelope built by `generateEventMetadata` (`eventId` UUID v7, `schemaVersion`, `correlationId`, `causationId`, aggregate id, type and version, and `occurredAt` passed by the caller) plus the subclass payload; each class declares its stable name as `static readonly EVENT_NAME` | Integration event ([ADR-0016](decisions/0016-integration-events-travel-through-an-outbox-and-an-inbox.md)) | `src/domain/events/domain-event.ts:DomainEvent` |
| Value object | Object validated when built, equal to another of the same class with equal primitives; no identity. It exposes no setters, and the ones of the kit keep no reference to the input that a caller could change them through | Aggregate root (has identity) | `src/domain/value-objects/value-object.ts:ValueObject` |
| Builder | Base for building an aggregate: declares required fields, validates them, then builds | Factory port `IBuilderFactory` | `src/domain/builders/builder.ts:Builder` |
| Event-sourced aggregate | Aggregate root whose state is rebuilt by replaying its events: `apply` changes the state and records, `rehydrate` replays without recording | State-stored aggregate (saved as a whole) | `src/domain/aggregate-root/event-sourced-aggregate-root.ts:EventSourcedAggregateRoot` |
| Length unit | One of five units (millimeter, centimeter, meter, inch, foot); the kit does not convert between them | — | `src/domain/value-objects/length-unit/length-units.constants.ts:LENGTH_UNITS` |
| Write repository | Port that stores and loads aggregates: `save`, `findById`. The ones that can delete also implement `IDeleteRepository` | Read repository | `src/domain/repositories/write.repository.ts:IWriteRepository` |
| Read repository | Port that returns read models, by id or by `Criteria` | Write repository | `src/domain/repositories/read.repository.ts:IReadRepository` |
| Version conflict | A write (`save`, `delete` or an event store `append`) based on a version that is no longer the stored one: another write got there first | Validation error | `src/domain/repositories/version-conflict.exception.ts:VersionConflictException` |
| Static CODE pattern | Each exception declares its code once as `static readonly CODE` and passes it as the type argument, so `error.code` is that literal | HTTP status (set per context, see error status registry) | `src/domain/value-objects/domain.exception.ts:DomainException` |

## Querying

| Term | Meaning | Not to be confused with | In code |
|---|---|---|---|
| Criteria | Immutable description of a search: filters, sorts and pagination | Query (a message) | `src/domain/querying/criteria/criteria.ts:Criteria` |
| Filter | One condition: field, operator (`FILTER_OPERATOR`) and value | Filter field registry | `src/domain/querying/filter/filter.ts` |
| Filter field registry | Per-context whitelist of the fields a request can filter and sort by. Each field is declared by its type, which gives its operators and how its text is converted, or only by its operators ([ADR-0032](decisions/0032-a-filter-field-declares-its-type-in-the-registry.md)) | Filter | `src/domain/querying/filter-field-registry/filter-field-registry.ts:FilterFieldRegistry` |
| Sort | Field plus direction (`SORT_DIRECTION`) | — | `src/domain/querying/sort/sort.ts` |
| Pagination | 1-based `page` and `pageSize` | Page view model | `src/domain/querying/pagination/pagination.ts` |
| Paginated result | One page of items plus the total count | Page view model (frontend shape) | `src/domain/querying/paginated-result.ts:PaginatedResult` |
| Page view model | What a UI needs to show a page: its data plus `totalPages`, `hasPrevious` and `hasNext` | Paginated result (domain shape) | `src/presentation/querying/page-view-model.ts:toPageViewModel` |
| Criteria input | Structured filters, sorts and pagination that `toCriteria` turns into a `Criteria`, checking every field against a filter field registry | Bracket notation (the same idea in a query string) | `src/transport/querying/criteria-input.ts:toCriteria` |
| Bracket notation | How a `Criteria` travels in a query string: `filter[name][contains]=ana&sort=-createdAt&page=2&pageSize=20` ([ADR-0008](decisions/0008-criteria-in-the-query-string-uses-brackets.md)) | — | `src/application/querying/query-string-to-criteria.ts:queryStringToCriteria`, `src/transport/querying/parse-criteria.ts:parseCriteria`, `src/presentation/querying/criteria-to-query-string.ts:criteriaToQueryString` |

## Application and messaging

| Term | Meaning | Not to be confused with | In code |
|---|---|---|---|
| Command | Message asking to change state; declares the type its handler returns | Domain event (a fact, not a request) | `src/application/commands/command.ts:Command` |
| Query | Message asking a question; changes no state | Criteria | `src/application/queries/query.ts:Query` |
| Handler | Code that serves one message type: `execute` for commands and queries, `handle` for events | — | `src/application/commands/command-handler.ts`, `src/application/queries/query-handler.ts`, `src/application/events/event-handler.ts` |
| Bus | Application port that routes a message to its handler: `dispatch` (command), `ask` (query), `publish` (events); `dispatch` and `ask` take an optional execution context | Middleware, Execution context ([ADR-0014](decisions/0014-buses-take-middleware-and-carry-an-execution-context.md)) | `src/application/*/` `*-bus.ts` |
| Middleware | `IBusMiddleware`, `(message, next) => result`, registered on the three buses with `use`; wraps every `dispatch`, `ask` and `publish` in registration order; for `publish` the message is the whole batch | Execution context (travels with the message, not through middleware) | `src/application/middleware/bus-middleware.ts:IBusMiddleware` |
| Execution context | The context of the message being handled: `correlationId`, `causationId`, the user and the tenant; travels through the `IExecutionContextStore` port, so events and middlewares read it without passing it by hand; user and tenant are nullable ids: the ADR-0020 auth ports resolve the principal and `toAuthContext` takes both ids from it, and both can stay null | Middleware (a wrapper, not carried data) | `src/application/execution-context/` |
| Correlation ID | Groups every event produced by one business operation; events recorded while handling a message take the handled message's context one | Causation ID (points at one cause) | `src/domain/events/domain-event.ts:IEventMetadata` |
| Causation ID | Id of the message that caused this one; for events recorded while handling a message it is the handled message's id, when it has one | Correlation ID (groups the whole operation) | `src/domain/events/domain-event.ts:IEventMetadata` |
| Clock | Port that supplies the current time (`now`), so domain code never reads the system clock; `SystemClock` reads it, `FixedClock` freezes it for tests | — | `src/application/clock/clock.ts:IClock`, `src/infrastructure/clock/` |
| Persistence mapper | Contract that converts an aggregate to the stored model (`toPersistence`) and back (`toDomain`); the aggregate is never the stored model ([ADR-0015](decisions/0015-persistence-unit-of-work-event-store-and-snapshots.md)) | Repository | `src/infrastructure/persistence/persistence-mapper.ts:IPersistenceMapper` |
| Unit of work | `IUnitOfWork.run(work)`: the transaction a command runs in. Changes registered inside the work commit in registration order when it succeeds and are discarded when it throws; the command-bus middleware (`UnitOfWorkCommandBusMiddleware`) runs each command inside it ([ADR-0015](decisions/0015-persistence-unit-of-work-event-store-and-snapshots.md)) | Persistence mapper (converts shapes, not transactions) | `src/application/persistence/unit-of-work.ts:IUnitOfWork`, `src/infrastructure/persistence/` |
| Event store | `IEventStore`: the storage of event-sourced aggregates as streams of events. `append(stream, events, expectedVersion)` throws `VersionConflictException` on a version mismatch; `read(stream, fromVersion)` replays one stream; `readAll(afterPosition)` reads the events of every stream after that position, in one global order by the monotonic position the store assigns each appended event ([ADR-0015](decisions/0015-persistence-unit-of-work-event-store-and-snapshots.md)) | Write repository (stores whole aggregates) | `src/domain/events/event-store.ts:IEventStore`, `src/infrastructure/persistence/in-memory-event-store.ts:InMemoryEventStore` |
| Stream | The events of one event-sourced aggregate, in version order, named `<aggregateType>:<storageKey(id)>` | Global order (every stream, by position) | `src/domain/events/event-store.ts:IEventStore` |
| Event-sourced repository | Write repository that appends an aggregate's new events to its stream and rebuilds it by replaying them | Event store (the port it writes to) | `src/infrastructure/persistence/event-sourced-repository.ts:EventSourcedRepository` |
| Projection | `IProjection`: builds a read model from the global stream; its `checkpoint` is the highest position consumed, and a rebuild starts again from 0 ([ADR-0019](decisions/0019-projections-rebuild-from-the-global-stream-sagas-wait-for-design.md)) | Read repository (serves the read model) | `src/application/projections/projection.ts:IProjection` |
| Snapshot | `ISnapshotStore`: the latest serialized state of an event-sourced aggregate at a stream `version`, so the repository restores it and replays only the events after it; the policy (`ISnapshotPolicy`, e.g. `EveryNEventsSnapshotPolicy`, every N events) decides when to take one ([ADR-0015](decisions/0015-persistence-unit-of-work-event-store-and-snapshots.md)) | Event store (keeps every event; a snapshot only skips replay) | `src/domain/events/snapshot-store.ts:ISnapshotStore`, `src/infrastructure/persistence/in-memory-snapshot-store.ts:InMemorySnapshotStore` |
| Port / adapter | A contract in the core layers and its implementation in `infrastructure`; the kit ships no adapter for an external system, only in-memory ones and those that need nothing but the runtime, such as `SystemClock` and `JsonMessageSerializer` ([ADR-0002](decisions/0002-buses-are-application-ports-with-in-memory-adapters.md)) | — | `src/infrastructure/` |
| Message type | The message's class, used by the in-memory buses as routing key | Event name (`EVENT_NAME`, used by serialization and routing) | `src/infrastructure/buses/message-type.ts:MessageType` |
| Integration event | Versioned public contract that crosses bounded contexts, separate from the domain model ([ADR-0016](decisions/0016-integration-events-travel-through-an-outbox-and-an-inbox.md)) | Domain event (internal to its context) | `src/application/events/integration-event.ts:IntegrationEvent` |
| Domain event translator | Port that turns one domain event into zero or more integration events; each application implements it | Message serializer (changes format, not meaning) | `src/application/events/domain-event-translator.ts:IDomainEventTranslator` |
| Message serializer | Port for the wire format of integration events; the kit ships a JSON one | — | `src/application/messages/message-serializer.ts:IMessageSerializer` |
| Event name registry | The known integration event contracts: name and version to the schema of the payload | Message type (the class itself) | `src/application/messages/event-name-registry.ts:EventNameRegistry` |
| Message publisher / consumer | Ports that send integration events out and route received ones to a handler by event name | Event bus (in process, domain events) | `src/application/messages/message-publisher.ts`, `src/application/messages/message-consumer.ts` |
| Job | Order for one worker, asked for by another app or by a schedule, through `IJobPublisher`; it may run more than once ([ADR-0037](decisions/0037-a-job-is-an-order-for-one-worker.md)) | Integration event (a fact for every subscriber), Command (in process) | `src/application/jobs/job-contract.ts:IJobContract`, `src/application/jobs/job-handler.ts:IJobHandler` |
| Consumer pipeline | `MessageConsumerPipeline`: wraps a message consumer with the inbox, the retry policy and the dead letter queue, in that order ([ADR-0016](decisions/0016-integration-events-travel-through-an-outbox-and-an-inbox.md)) | OutboxRelay (the sending side) | `src/infrastructure/messaging/message-consumer-pipeline.ts:MessageConsumerPipeline` |
| Retry policy | Exponential backoff with jitter and a maximum of attempts | Circuit breaker (stops calling) | `src/infrastructure/messaging/retry-policy.ts:RetryPolicy` |
| Dead letter queue | `IDeadLetterQueue`: the port that receives the integration events that are given up: those that can never be published, and those whose handler keeps failing in `MessageConsumerPipeline`. `record` stores an `IDeadLetterMessage` — the event, its last error unwrapped as `unknown`, and the attempts counted 1-based, the way `RetryPolicy` counts them; `readAll` resolves with a snapshot in record order, each entry (`IDeadLetterEntry`) with the `id` and `recordedAt` the queue gave it, and `remove` takes one out. To replay an entry, publish its event and then remove it. The kit ships the in-memory default, `InMemoryDeadLetterQueue` ([ADR-0016](decisions/0016-integration-events-travel-through-an-outbox-and-an-inbox.md)) | — | `src/application/messages/dead-letter-queue.ts:IDeadLetterQueue`, `src/infrastructure/messaging/in-memory-dead-letter-queue.ts:InMemoryDeadLetterQueue` |
| Outbox | `IOutbox`: the port that stores integration events inside the unit of work. `append` registers the entry with the running unit of work, so it is visible to `readPending` only when the work commits and is discarded when it throws (`UnitOfWorkNotActiveException` outside an active unit); `readPending` returns the pending entries in append order, all or the oldest `limit`; `claimPending` leases the oldest free ones to one claimant until the lease ends or `release` frees them; `markSent` takes an entry out of the pending list and `discard` removes one that ended in the dead letter queue. The kit ships `InMemoryOutbox`, which hooks each append to `InMemoryUnitOfWork.registerChange`, so an entry never exists for a work that throws ([ADR-0016](decisions/0016-integration-events-travel-through-an-outbox-and-an-inbox.md)) | Event store (keeps events to replay event-sourced aggregates, not to publish them) | `src/application/messages/outbox.ts:IOutbox`, `src/infrastructure/messaging/in-memory-outbox.ts:InMemoryOutbox` |
| OutboxEntry | One integration event waiting to leave, as stored in an outbox: the `id` the outbox gave it (the relay marks and discards by it), the `event` waiting to be published and `appendedAt`, when it was appended inside its unit of work; the pending/sent state lives in the adapter, not here | — | `src/application/messages/outbox.ts:OutboxEntry` |
| OutboxRelay | Claims the outbox's pending entries in batches and publishes each across the boundary through `IMessagePublisher` under `RetryPolicy.execute`: success marks the entry sent; a `MessageRejectedException` records it in the dead letter queue and discards the entry; any other final failure propagates the last error and leaves that entry and the ones behind it pending — delivery at least once, in append order with one relay. Several relays share the entries, with no order between them. Built without a policy it uses three attempts with exponential backoff from 100ms | Buses (route messages to in-process handlers; the relay publishes integration events to the outside) | `src/infrastructure/messaging/outbox-relay.ts:OutboxRelay` |
| Inbox | `IInbox`: the port that makes a message run once, the receiving end of the at-least-once delivery the relay brings: `claim` takes an id atomically and answers `claimed`, `in-progress` or `processed`, `complete` marks it processed, optionally with a value that later claims return, and `release` gives it up after a failure. Both take the token that came with `claimed`, and ignore one that is not the current one. The kit ships `InMemoryInbox`, and `DuplicateDropEventBusMiddleware` — it takes one integration event per invocation, so it goes on `InMemoryMessageConsumer.use` and `InMemoryEventBus` does not accept it — drops a processed event without invoking its handler and rejects a concurrent duplicate with `MessageInProgressException`. `prune` deletes the ids processed before a date. An adapter must let the claim of a crashed process expire ([ADR-0016](decisions/0016-integration-events-travel-through-an-outbox-and-an-inbox.md), [ADR-0024](decisions/0024-the-inbox-claims-a-message-before-the-work-runs.md)) | Outbox (stores events waiting to leave; the inbox remembers events already received) | `src/application/messages/inbox.ts:IInbox`, `src/infrastructure/messaging/in-memory-inbox.ts:InMemoryInbox`, `src/infrastructure/messaging/duplicate-drop-middleware.ts:DuplicateDropEventBusMiddleware` |

## Resilience and observability

| Term | Meaning | Not to be confused with | In code |
|---|---|---|---|
| Circuit breaker | Rejects calls after repeated failures until a probe succeeds; `closed`, `open` or `half-open` ([ADR-0017](decisions/0017-resilience-retries-circuit-breaker-timeout-cache-and-health.md)) | Retry policy (calls again) | `src/infrastructure/resilience/circuit-breaker.ts:CircuitBreaker` |
| Timeout | Rejects a call that runs too long and aborts the signal it was given | — | `src/infrastructure/resilience/timeout.ts:Timeout` |
| Cache | Port that keeps a value for a time to live | Read repository | `src/application/cache/cache.ts:ICache` |
| Health indicator | Named check of one dependency, `healthy` or `unhealthy` | Health report | `src/application/health/health.ts:IHealthIndicator` |
| Health report | Combined result of every indicator; the source of the liveness and readiness responses | — | `src/application/health/health-aggregator.ts:HealthAggregator` |
| Logger | Port that receives log entries: level, message and fields ([ADR-0018](decisions/0018-observability-goes-through-logger-and-metrics-ports.md)) | Metrics | `src/application/observability/logger.ts:ILogger` |
| Metrics | Port for counters and observed values | Logger | `src/application/observability/metrics.ts` |

## Edges

| Term | Meaning | Not to be confused with | In code |
|---|---|---|---|
| Problem Details | RFC 9457 error body (`type`, `title`, `status`, `detail`, `instance`, plus `code` and optional `errors`), media type `application/problem+json` | `ProblemDetailsError` (its client-side reading) | `src/transport/errors/problem-details.ts:toProblemDetails` |
| Error status registry | Per-context map from exception `code` to HTTP status; unregistered codes answer 500 ([ADR-0006](decisions/0006-http-status-comes-from-a-per-context-registry.md)) | — | `src/transport/errors/error-status-registry.ts:ErrorStatusRegistry` |
| `INTERNAL_ERROR` / `UNKNOWN_ERROR` | The server's code for a failure that is not a kit exception / the client's code for an error body it cannot read | — | `src/transport/errors/internal-error-code.constants.ts`, `src/presentation/errors/unknown-error-code.constants.ts` |
| Request issue | One problem in a request: `detail` plus a JSON `pointer` or a query `parameter`, and an optional `code` | — | `src/application/exceptions/invalid-request.exception.ts` |
| Standard Schema | Validator interface shared by Zod, Valibot, ArkType and others; the kit copies its types and has no runtime dependency on any validator | — | `src/application/validation/standard-schema.ts` |
| Principal | Who makes the request: a user and, optionally, a tenant | Execution context (carries their ids) | `src/transport/auth/principal.ts:IPrincipal` |
| Authenticator / Authorizer | Ports that turn a token into a principal, and check a permission per tenant ([ADR-0020](decisions/0020-transport-and-presentation-edges.md)) | — | `src/transport/auth/authenticator.ts:IAuthenticator`, `src/transport/auth/authorizer.ts:IAuthorizer` |
| Idempotency key | Key a client sends so the server answers a repeated request without running it again; remembered in the inbox together with the operation, user and tenant | Correlation ID (traces, never drops) | `src/transport/idempotency/idempotent-dispatch.ts:dispatchIdempotently` |
| MCP tool | A named operation a Model Context Protocol client can call; it builds a command or a query ([ADR-0021](decisions/0021-graphql-and-mcp-ship-as-subpaths-with-optional-peers.md)) | — | `src/transport/mcp/tool-registry.ts:IMcpTool` |
| Request state | One request's state for a UI: `idle`, `loading`, `success` or `error` | — | `src/presentation/state/request-state.constants.ts:RequestState` |
