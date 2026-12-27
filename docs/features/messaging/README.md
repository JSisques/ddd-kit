---
title: Messaging — overview
owner: Javier Plaza Sisqués
sources:
  - src/application/commands/**
  - src/application/events/**
  - src/application/exceptions/**
  - src/application/execution-context/**
  - src/application/jobs/**
  - src/application/messages/**
  - src/application/middleware/**
  - src/application/queries/**
  - src/infrastructure/buses/**
  - src/infrastructure/execution-context/**
  - src/infrastructure/jobs/**
  - src/infrastructure/messaging/**
  - src/infrastructure/repositories/in-memory-write-repository.ts
  - src/infrastructure/serialization/**
  - src/presentation/headers/**
  - src/transport/auth/**
  - src/transport/context/**
  - src/transport/idempotency/**
verified: c821ecc
status: current
---

# Messaging

The kit's CQRS-style messaging. Inside one process, [Commands, Queries and Domain events](../../glossary.md)
travel through three buses ([ADR-0002](../../decisions/0002-buses-are-application-ports-with-in-memory-adapters.md)).
Across bounded contexts, only integration events travel, through an outbox and an inbox
([ADR-0016](../../decisions/0016-integration-events-travel-through-an-outbox-and-an-inbox.md)). The kit also
carries an execution context through both, and defines the auth, header and idempotency pieces at the edges
([ADR-0020](../../decisions/0020-transport-and-presentation-edges.md)). Nothing here needs a framework.

Main use cases:

- A use case sends a command to change state, or a query to read it.
- A [write repository](../querying/README.md) publishes the domain events an aggregate recorded.
- An application turns domain events into integration events and relays them at least once.
- An application asks a worker for a job.
- A receiver drops repeated events, and a server drops repeated requests.

## Buses and middleware

```mermaid
flowchart TB
    caller["Application code"]
    repo["InMemoryWriteRepository"]
    cq["InMemoryCommandBus<br/>InMemoryQueryBus"]
    eb["InMemoryEventBus"]
    mw["IBusMiddleware chain"]
    ctx["IExecutionContextStore"]
    handler["Command or query handler"]
    events["Event handlers"]

    caller --> cq
    cq --> mw --> handler
    cq -->|establishes context| ctx
    repo -->|publish| eb
    eb --> mw
    mw --> events
```

| Component | Responsibility | Code |
|---|---|---|
| `Command`, `Query` | Base classes for an intent to change state and for a question; each instance gets a UUID v7 `id`, used for causation; the result type exists only for the type checker | `src/application/commands/command.ts`, `src/application/queries/query.ts` |
| `ICommandHandler`, `IQueryHandler` | One handler per command or query type; fails by throwing | `src/application/commands/command-handler.ts`, `src/application/queries/query-handler.ts` |
| `IEventHandler` | Reacts to one domain event type; any number of handlers, or none | `src/application/events/event-handler.ts` |
| `ICommandBus`, `IQueryBus`, `IEventBus` | Ports: `dispatch`, `ask`, `publish` | `src/application/commands/command-bus.ts`, `src/application/queries/query-bus.ts`, `src/application/events/event-bus.ts` |
| `InMemoryCommandBus`, `InMemoryQueryBus`, `InMemoryEventBus` | One-process adapters; route by the exact class (`MessageType`) | `src/infrastructure/buses/` |
| `IBusMiddleware` | Wraps every `dispatch`, `ask` or `publish`; added with `use`, first added is outermost; `next` runs at most once; for `publish` the message is the whole batch | `src/application/middleware/bus-middleware.ts`, `src/infrastructure/buses/middleware-chain.ts` |
| `ApplicationException` | Base of application failures, with a literal `code` | `src/application/exceptions/application.exception.ts` |
| `HandlerNotFoundException`, `HandlerAlreadyRegisteredException` | Wiring mistakes: `HANDLER_NOT_FOUND`, `HANDLER_ALREADY_REGISTERED` | `src/infrastructure/buses/` |

Routing reads `message.constructor`. There is no name-based routing and no fallback to a base class.
Handlers and buses return values directly and fail by throwing
([ADR-0003](../../decisions/0003-handlers-fail-with-typed-exceptions.md)); how exceptions reach a client is in
[errors](../errors/README.md). The kit's own middlewares are described in
[aggregates and events](../aggregates-and-events/README.md) (unit of work) and
[observability](../observability/README.md).

## Execution context

`dispatch` and `ask` take an optional `IExecutionContext`: `correlationId`, `causationId`, `userId`,
`tenantId` ([ADR-0014](../../decisions/0014-buses-take-middleware-and-carry-an-execution-context.md)). The bus
establishes it around the middleware chain and the handler. An explicit context is used as it is. Without
one, the bus copies the correlation, user and tenant of the message being handled and sets `causationId` to
that message's id, or starts a fresh context. `publish` makes each event the
handled message while its handlers run: the context has the correlation and causation of the event, and the user
and tenant of the message being handled when it was published. So a command that an event handler dispatches is
caused by the event. The middlewares of `publish` wrap the whole batch and see the context of the publisher.

While a message is being handled, `InMemoryWriteRepository.save` and `delete` stamp the recorded events with its
correlation and id before publishing them, and `EventSourcedRepository.save` before appending them. With a unit
of work, `InMemoryWriteRepository` stamps at the call and publishes after the
commit, in the context of the message handled at that call
([what the unit of work covers](../aggregates-and-events/README.md)).

| Component | Responsibility | Code |
|---|---|---|
| `IExecutionContext`, `IHandledMessage` | The context, and the context plus the handled `messageId` | `src/application/execution-context/execution-context.ts` |
| `IExecutionContextStore` | Port that holds the handled message; set it with `runWithMessage`, read it with `currentHandledMessage` and `currentExecutionContext`. A store whose overlapping runs can read each other's message declares `sharesRuns` | `src/application/execution-context/execution-context-store.ts` |
| `AsyncLocalStorageExecutionContextStore` | Node store that isolates concurrent runs | `src/infrastructure/execution-context/` |

The default store uses `AsyncLocalStorage` when the runtime offers it through `process.getBuiltinModule`, as every
supported Node version does, so requests that overlap never see each other's context. On a runtime that has
`node:async_hooks` but not that function, call
`configureExecutionContextStore(new AsyncLocalStorageExecutionContextStore())` at the composition root.

Elsewhere, such as a browser, the default store is a portable one. It handles nesting, but while runs overlap, one
can read the message of a run that started after it. So nothing inherits a user or a tenant there: a nested
`dispatch` that needs them must be given the context explicitly. It still inherits the correlation. `publish` takes
no context, so event handlers there never see the user or the tenant of the publisher.

With `AsyncLocalStorage`, work started inside a handler that outlives it (a timer, a promise nobody awaits, a poller
created on first use) keeps the context of that handler, user and tenant included. Start long-lived work at the
composition root, or give what it dispatches its own context.

## Integration events, outbox and inbox

```mermaid
flowchart LR
    tr["IDomainEventTranslator"] -->|integration events| ob["IOutbox"]
    relay["OutboxRelay"] -->|claims| ob
    relay --> retry["RetryPolicy"]
    relay --> pub["IMessagePublisher"]
    relay -->|rejected message| dlq["IDeadLetterQueue"]
    cons["IMessageConsumer"] --> handler["MessageHandler"]
    pipe["MessageConsumerPipeline"] -->|1 drops duplicates| dedupe["DuplicateDropEventBusMiddleware"]
    pipe -->|2 retries| retry
    pipe -->|3 failed event| dlq
    pipe -->|delivers| cons
    dedupe --> inbox["IInbox"]
    ser["IMessageSerializer"] --> reg["EventNameRegistry"]
```

The diagram has gaps on purpose: the kit does not connect the translator to the outbox or the publisher to the
consumer. The application does that wiring, wraps its consumer in `MessageConsumerPipeline`, and calls
`relay()` itself. [Flows](flows.md) shows the behaviour and the failure paths.

An integration event carries `correlationId`, `causationId` and `tenantId`, so tracing does not stop at the outbox.
On the other side, a consumer adapter runs the handler with
`runWithMessage(integrationEventToHandledMessage(event), …)`, as `InMemoryMessageConsumer` does: what the handler
dispatches keeps the correlation and is caused by the event, and keeps the tenant too unless the portable context
store is in use. The user does not cross: another context
must not act with an identity it did not authenticate. The tenant is the one the producer wrote, so consume only
from trusted sources.

| Component | Responsibility | Code |
|---|---|---|
| `IntegrationEvent`, `generateIntegrationEvent` | Versioned public contract, apart from `DomainEvent`; the factory validates name, version, date and id, and takes the correlation, cause and tenant from the message being handled | `src/application/events/integration-event.ts` |
| `IDomainEventTranslator` | Port: one domain event to zero or more integration events; the application implements it | `src/application/events/domain-event-translator.ts` |
| `IMessageSerializer`, `JsonMessageSerializer` | Wire format; the JSON adapter rejects unparseable JSON, an event with another name, an envelope that breaks the rules of `generateIntegrationEvent`, an unregistered name or version, and a payload that fails its schema. It returns a plain object | `src/application/messages/message-serializer.ts`, `src/infrastructure/serialization/` |
| `EventNameRegistry` | Known contracts: maps a name and version to the [Standard Schema](https://standardschema.dev/) of the payload, and rejects a second schema for the same pair | `src/application/messages/event-name-registry.ts` |
| `IMessagePublisher`, `InMemoryMessagePublisher` | Sends an event out; the in-memory one only records it | `src/application/messages/message-publisher.ts`, `src/infrastructure/messaging/in-memory-message-publisher.ts` |
| `MessageRejectedException` | `MESSAGE_REJECTED`: the publisher throws it when the message itself can never be published, never for an outage | `src/application/messages/message-rejected.exception.ts` |
| `IMessageConsumer`, `InMemoryMessageConsumer` | One handler per event name (a different second one throws), run in the context the event carries; an unknown name is ignored, a handler error propagates, with no retry or dead letter. The in-memory one takes middleware with `use`, first added outermost, and runs it only for events that have a handler | `src/application/messages/message-consumer.ts`, `src/infrastructure/messaging/in-memory-message-consumer.ts` |
| `MessageConsumerPipeline` | Wraps an `IMessageConsumer` with the inbox, the retry policy and the dead letter queue, in that order | `src/infrastructure/messaging/message-consumer-pipeline.ts` |
| `RetryPolicy` | Exponential backoff with jitter and a maximum of attempts; an optional `shouldRetry(error)` stops at an error not worth retrying. `maxDelayMs` cannot exceed 2147483647, the longest delay a Node.js timer can hold | `src/infrastructure/messaging/retry-policy.ts` |
| `IDeadLetterQueue`, `InMemoryDeadLetterQueue` | Keeps the event, last error and attempt count of a message that was given up, with an id and the time it was recorded; `remove` takes an entry out | `src/application/messages/dead-letter-queue.ts`, `src/infrastructure/messaging/in-memory-dead-letter-queue.ts` |
| `IOutbox`, `InMemoryOutbox` | Pending integration events, appended inside a unit of work and visible only after it commits; `claimPending` leases a batch to one relay. The in-memory one takes `appendedAt` and the leases from an optional `IClock` | `src/application/messages/outbox.ts`, `src/infrastructure/messaging/in-memory-outbox.ts` |
| `OutboxRelay` | Claims pending entries in batches and publishes them, at least once; an outage stops it and keeps them pending. In order with one relay; several share the work without an order between them | `src/infrastructure/messaging/outbox-relay.ts` |
| `IInbox`, `InMemoryInbox` | Claims an id before the work, with a token that `complete` and `release` take, and remembers the processed ones with their values; `prune(processedBefore)` deletes the old ones ([how long to keep them](flows.md#pruning-the-inbox)); the in-memory adapter copies the values, which must be plain data | `src/application/messages/inbox.ts`, `src/infrastructure/messaging/in-memory-inbox.ts` |
| `MessageInProgressException` | `MESSAGE_IN_PROGRESS`: a duplicate arrived while the first run is still going | `src/application/messages/message-in-progress.exception.ts` |
| `DuplicateDropEventBusMiddleware` | Skips an already processed integration event; it takes one `IntegrationEvent`, so it goes on `InMemoryMessageConsumer.use`, not on `InMemoryEventBus.use` despite its name | `src/infrastructure/messaging/duplicate-drop-middleware.ts` |

## Jobs

A job is an order for one worker, not a fact for every subscriber
([ADR-0037](../../decisions/0037-a-job-is-an-order-for-one-worker.md)). It does not go through the outbox: the caller
knows if it could not be asked for. The [README](../../../README.md#jobs) says when to use a job and when an event.

| Component | Responsibility | Code |
|---|---|---|
| `IJobContract` | The queue, the name and the schema of the data; both apps share it | `src/application/jobs/job-contract.ts` |
| `IJobPublisher`, `InMemoryJobPublisher` | Asks for a job. The in-memory one records it, runs no handler and does not check the data; `failWith` makes it fail | `src/application/jobs/job-publisher.ts`, `src/infrastructure/jobs/in-memory-job-publisher.ts` |
| `IJobHandler`, `IJobRun` | Runs a job, maybe more than once for the same `id` | `src/application/jobs/job-handler.ts` |
| `JobNotPublishedException` | `JOB_NOT_PUBLISHED`: the publisher cannot confirm that the queue has the job | `src/application/jobs/job-not-published.exception.ts` |
| `InvalidJobDataException` | `INVALID_JOB_DATA`: the data does not match the contract; the adapter throws it before the handler and does not retry | `src/application/jobs/invalid-job-data.exception.ts` |

## Edges: auth, headers and idempotency

| Component | Responsibility | Code |
|---|---|---|
| `executionContextFromHeaders` | Takes the correlation id from a valid `x-correlation-id`, else the `traceparent` trace id, else a new one; returns it also as `responseCorrelationId`; user, tenant and causation are null | `src/transport/context/execution-context-headers.ts` |
| `IAuthenticator`, `IPrincipal` | Port that turns a token into a user and tenant; a rejected token is `UnauthenticatedException` | `src/transport/auth/authenticator.ts`, `src/transport/auth/principal.ts`, `src/transport/auth/unauthenticated.exception.ts` |
| `toAuthContext` | Takes `userId` and `tenantId` from a principal; the application merges them into the context | `src/transport/auth/principal.ts` |
| `IAuthorizer` | Port that checks a permission per tenant; a null tenant never means any tenant. A denied permission is `ForbiddenException` | `src/transport/auth/authorizer.ts`, `src/transport/auth/forbidden.exception.ts` |
| `dispatchIdempotently` | Returns the stored result for an `Idempotency-Key` the same operation, user and tenant already used, and rejects another payload | `src/transport/idempotency/idempotent-dispatch.ts` |
| `withClientHeaders` | Front end helper that sets `x-correlation-id` and, when given, `Idempotency-Key` | `src/presentation/headers/client-headers.ts` |

The token format, the permission model and the reading of the token from the request belong to the
application.

## Depends on / used by

- Uses: `DomainEvent` and the aggregate's event buffer
  ([aggregates and events](../aggregates-and-events/README.md)), and the unit of work the in-memory outbox
  registers with.
- Used by: applications that write use cases; `InMemoryWriteRepository` publishes through `IEventBus`.

## Not built yet

- Broker adapters. The buses, publisher and consumer work in one process, and cross-process delivery and
  ordering belong to the adapters an application writes.
- An adapter that sends and runs jobs, with their schedules, retries and concurrency.
- Durable outbox, inbox and dead letter queue adapters. The in-memory ones lose everything on restart.
- A command that replays dead letters. The application publishes the entry's event and then removes the entry.
- Implementations of `IDomainEventTranslator`, `IAuthenticator` and `IAuthorizer`.

## See also

[Flows](flows.md) · [Glossary](../../glossary.md) · ADRs:
[0002](../../decisions/0002-buses-are-application-ports-with-in-memory-adapters.md),
[0003](../../decisions/0003-handlers-fail-with-typed-exceptions.md),
[0014](../../decisions/0014-buses-take-middleware-and-carry-an-execution-context.md),
[0016](../../decisions/0016-integration-events-travel-through-an-outbox-and-an-inbox.md),
[0020](../../decisions/0020-transport-and-presentation-edges.md),
[0024](../../decisions/0024-the-inbox-claims-a-message-before-the-work-runs.md),
[0037](../../decisions/0037-a-job-is-an-order-for-one-worker.md)

No `data.md`: the kit defines no persistent schema for these messages. No `states.md`: an outbox entry only
goes from pending to sent or discarded, which the relay flow covers.

## Open questions

- Should `HANDLER_NOT_FOUND` and `HANDLER_ALREADY_REGISTERED` get a registered HTTP status (see
  [errors](../errors/README.md))? `TBD (owner: Javier Plaza Sisqués)`
- Should an event handler that throws stop the delivery, as `InMemoryEventBus` does today? A middleware wraps
  the whole batch, so it cannot isolate one handler. `TBD (owner: Javier Plaza Sisqués)`
