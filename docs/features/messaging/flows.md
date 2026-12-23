---
title: Messaging — flows
owner: Javier Plaza Sisqués
sources:
  - src/application/commands/**
  - src/application/events/**
  - src/application/execution-context/**
  - src/application/messages/**
  - src/application/middleware/**
  - src/application/queries/**
  - src/infrastructure/buses/**
  - src/infrastructure/messaging/**
  - src/infrastructure/persistence/in-memory-unit-of-work.ts
  - src/infrastructure/repositories/in-memory-write-repository.ts
  - src/transport/idempotency/**
verified: 0d96693
status: current
---

# Flows

The flows below follow the in-memory adapters, the only ones the kit ships. A command and a query follow the
same shape; only the method name differs ([ADR-0002](../../decisions/0002-buses-are-application-ports-with-in-memory-adapters.md)).

## Registering a handler

```mermaid
flowchart TB
    start["register(Type, handler)"] --> known{"handlers.has(Type)?"}
    known -->|yes| dup["throw HandlerAlreadyRegisteredException synchronously<br/>(type.name in the message)"]
    known -->|no| set["handlers.set(Type, handler)"]
    note["Command and query: one handler per class"] -.-> known
    ev["InMemoryEventBus.subscribe(Type, handler)"] -.->|"no check, appends"| list["handlers.push into the array for Type"]
```

- `InMemoryCommandBus.register` and `InMemoryQueryBus.register` throw
  `HandlerAlreadyRegisteredException` (`HANDLER_ALREADY_REGISTERED`) **synchronously**, not as a rejected
  promise, and keep the first handler (`src/infrastructure/buses/in-memory-command-bus.ts:register`).
- `InMemoryEventBus.subscribe` accepts any number of handlers per event type and appends to the list
  (`src/infrastructure/buses/in-memory-event-bus.ts:subscribe`).

## Command dispatch

```mermaid
sequenceDiagram
    autonumber
    participant C as Caller
    participant B as InMemoryCommandBus
    participant H as ICommandHandler
    C->>B: dispatch(new PlaceOrder('book'))
    B->>B: resolve the context, run the middlewares
    B->>B: type = command.constructor
    alt no handler for that exact class
        B-->>C: reject HandlerNotFoundException<br/>code HANDLER_NOT_FOUND, "No handler registered for PlaceOrder"
    else handler registered
        B->>H: execute(command)
        alt handler succeeds
            H-->>B: result
            B-->>C: resolve result, typed as the command result
        else handler throws
            H-->>B: throw error
            B-->>C: reject the same error, unwrapped
        end
    end
```

Grounded in `src/infrastructure/buses/in-memory-command-bus.ts:dispatch` and
`src/infrastructure/buses/in-memory-buses.spec.ts` ("propagates what the handler throws"). The bus has no
retry, timeout or transaction of its own (a middleware can add them) and does not wrap the handler's error
([ADR-0003](../../decisions/0003-handlers-fail-with-typed-exceptions.md)).

## Query ask

Identical to dispatch, with `ask(query)` and `IQueryHandler.execute`
(`src/infrastructure/buses/in-memory-query-bus.ts:ask`). A query with no handler rejects with
`HandlerNotFoundException` as well; the difference is only the method name and that the answer is a value the
caller reads, with no state change.

## Publishing domain events

The write repository is the usual publisher: `save` stores the aggregate, publishes `peekDomainEvents()`, and
then clears the events it published with `clearDomainEvents(events.length)`, so one recorded during the publish
stays; `delete` publishes the same way (`src/infrastructure/repositories/in-memory-write-repository.ts`).
The diagram leaves out the middlewares, which wrap the whole batch.

If the repository has a `unitOfWork` and a run is active, `save` stores and publishes nothing yet, and takes the events off the aggregate. Handlers run
after the outermost run commits, so a handler that throws rejects `run`, the aggregate stays stored and it no
longer holds its events. Append to the outbox in the command handler, not in a domain event handler.

```mermaid
sequenceDiagram
    autonumber
    participant U as Use case
    participant W as InMemoryWriteRepository
    participant B as InMemoryEventBus
    participant H1 as Handler 1
    participant H2 as Handler 2
    U->>W: save(aggregate)
    W->>W: version check, store snapshot at version + 1
    W->>B: publish(aggregate.peekDomainEvents())
    loop each event, in array order
        loop each handler of event.constructor, in subscription order
            B->>H1: handle(event)
            alt handler throws
                H1-->>B: throw error
                B-->>W: reject the same error
                W-->>U: reject, the aggregate stays stored and keeps its events
            else handler succeeds
                H1-->>B: ok
                B->>H2: handle(event)
                H2-->>B: ok
            end
        end
    end
    B-->>W: resolve
    W->>W: aggregate.clearDomainEvents(events.length)
    W-->>U: resolve
```

What the code does when an event handler throws
(`src/infrastructure/buses/in-memory-event-bus.ts:publish`, tested in
`src/infrastructure/buses/in-memory-buses.spec.ts`, "stops at the first handler that throws"):

- The remaining handlers **of that event** do not run: the loop `await`s each handler and lets the error escape.
- Every **later event of the batch** does not run either: one event stops the whole `publish`.
- The error reaches the caller as-is. With `InMemoryWriteRepository` outside a unit of work, `clearDomainEvents` never runs, so the
  stored aggregate still holds its events. A second `save` of that same instance publishes them again
  ([how to recover the events](../aggregates-and-events/README.md#when-a-publish-fails-after-a-save)).
- An event nobody subscribes to is accepted and ignored (`publish` resolves `undefined`).
- Delivery order is: events in the given order, and within an event, handlers in subscription order, one at a
  time. There is no isolation between handlers and no dead-letter path.

> Inferred: stopping at the first failure is a deliberate starting point for tests and prototypes, where a
> failing handler must be visible.

## Outbox relay

The application translates a domain event and appends the result inside a
[unit of work](../aggregates-and-events/README.md). `InMemoryOutbox.append` throws
`UnitOfWorkNotActiveException` outside one, and a work that throws discards the entry. It also discards the
aggregate writes when the repository or event store was given the same unit of work
([what the unit of work covers](../aggregates-and-events/README.md)).

```mermaid
sequenceDiagram
    autonumber
    participant A as Application
    participant R as OutboxRelay
    participant O as IOutbox
    participant P as IMessagePublisher
    participant D as IDeadLetterQueue
    A->>R: relay()
    R->>O: release(claimant), what an earlier relay left claimed
    loop until a claim returns fewer entries than the batch size
        R->>O: claimPending(claimant, limit, leaseMs)
        loop each entry, in append order, during the first half of the lease
            loop until success, rejection or attempts run out (RetryPolicy)
                R->>P: publish(event)
            end
            alt published
                R->>O: markSent(id)
            else MessageRejectedException
                R->>D: record(event, lastError, attempts)
                R->>O: discard(id)
            else any other failure
                R->>O: release(claimant)
                R-->>A: reject the last error, this entry and the rest stay pending
            end
        end
    end
    R-->>A: resolve
```

- The default policy makes 3 attempts, with backoff from 100 ms up to 10 s and jitter that removes up to half
  of each delay (`outbox-relay.ts`, `retry-policy.ts`).
- The publisher throws `MessageRejectedException` when the message itself can never be published, such as one
  over the broker's size limit. The relay does not retry it: it dead-letters the message and goes on, so its
  constructor requires a dead letter queue.
- Any other failure, `CIRCUIT_OPEN` included, is taken for an outage. The entry is tried first again on the next
  `relay()`, so a publisher that reports a bad message with another error blocks the entries behind it.
- By default a relay claims 100 entries at a time for 60 s (`batchSize` and `leaseMs`). It starts entries only in the
  first half of the lease, then releases what is left and claims again. Keep `leaseMs` above twice the time that
  publishing one entry can take, retries included.
- Order: `relay()` publishes in append order and never publishes an entry while an earlier one is pending, as long as
  no other relay instance holds entries. A dead-lettered message leaves a gap, and replaying it later publishes it out of order. To replay it, publish the entry's `event` and
  then `remove` the entry: a failure between the two publishes it twice instead of losing it.
- `relay()` rejects during an outage: catch it in the scheduler that calls it, and call it again later.
- If `record` rejects, `relay()` rejects with an `AggregateError` whose `errors` are the publisher's rejection and
  the queue's error, in that order. If `discard` rejects, `relay()` rejects with that error. Either way the entry
  stays pending.
- If `markSent` fails after a publication, the event is published again next time. An entry that takes longer than
  half the lease to publish can also be published twice.
- A `relay()` called while another runs on the same instance joins it and settles with it.
- Several relays over the same outbox, such as one per process, share the entries: a claimed one belongs to one relay
  until its lease ends. There is no order between relays. The entries of a relay that died wait for its lease to end,
  while later ones are published. When the order matters, run one relay and, after a crash, wait for `leaseMs` before
  the new process relays: it is another instance, and the entries of the old one are still claimed.

## Inbox: dropping duplicate events

`DuplicateDropEventBusMiddleware` wraps the handling of one integration event. Add it to the consumer with
`consumer.use(new DuplicateDropEventBusMiddleware(inbox))`; another consumer calls its `handle(event, next)`.

```mermaid
sequenceDiagram
    autonumber
    participant C as Consumer
    participant M as DuplicateDropEventBusMiddleware
    participant I as IInbox
    participant H as Handler
    C->>M: handle(event, next)
    M->>I: claim(eventId)
    alt already processed
        M-->>C: resolve undefined, handler skipped
    else in progress
        M-->>C: MessageInProgressException, deliver it again
    else claimed
        Note over M,I: the claim comes with a token
        M->>H: next()
        alt handler fails
            M->>I: release(eventId, token)
            H-->>C: same error
        else handler succeeds
            M->>I: complete(eventId, token)
            M-->>C: result
        end
    end
```

The claim is atomic, so two simultaneous deliveries run the handler once. If `complete` fails, the error
propagates and the claim is kept. An adapter must let the claim of a crashed process expire; `InMemoryInbox`
does not, because it lives in one process. The token of a claim lets the inbox ignore a run that outlived its
claim: it can neither free nor complete the claim of the run that replaced it ([ADR-0024](../../decisions/0024-the-inbox-claims-a-message-before-the-work-runs.md)).

If the handler fails and `release` fails too, the caller gets the error of the handler and the id stays claimed.
Pass `{ onReleaseError: (error, id) => … }` as the last argument of the middleware or the pipeline, or as an
option of `dispatchIdempotently`, to log it.

### Pruning the inbox

The inbox grows with every message. `IInboxPruner.prune(processedBefore)` deletes the ids processed before that
date, with their values, and returns how many. It never touches a claim in progress. The kit schedules nothing:
the application decides how long to keep the ids and when to prune.

```ts
const KEEP_MS = 30 * 24 * 60 * 60 * 1000; // longer than the broker can redeliver
await inbox.prune(new Date(clock.now().getTime() - KEEP_MS));
```

A deleted id can be claimed again, so its message runs again if it arrives. Keep the ids for longer than the
broker can redeliver a message. If the inbox also serves `dispatchIdempotently`, keep them for longer than a
client can repeat a request too.

## Consumer pipeline

`new MessageConsumerPipeline(consumer, inbox, retryPolicy, deadLetterQueue)` wraps any `IMessageConsumer`. The
application registers its handlers on the pipeline and calls its `deliver` with each event the broker sends.

```mermaid
sequenceDiagram
    autonumber
    participant B as Broker adapter
    participant P as MessageConsumerPipeline
    participant I as IInbox
    participant C as Wrapped consumer
    participant D as IDeadLetterQueue
    B->>P: deliver(event)
    P->>I: claim(eventId)
    alt already processed
        P-->>B: resolve, event dropped
    else claimed
        loop until success or the policy gives up (RetryPolicy)
            P->>C: deliver(event)
        end
        alt handler succeeded
            P->>I: complete(eventId, token)
        else policy gave up
            P->>D: record(event, lastError, attempts)
            P->>I: release(eventId, token)
        end
        P-->>B: resolve
    end
```

The order matters: one claim covers every attempt, and only an event that ran out of attempts is given up. If
`deliver` resolves, the broker can acknowledge the event. If it rejects, the broker must deliver it again:

| Step that fails | `deliver` | The event |
|---|---|---|
| `claim`, or the event is still in progress | rejects with that error, or `MESSAGE_IN_PROGRESS` | the handler does not run |
| Handler, with attempts left | goes on | the policy retries it |
| Handler, given up | resolves | in the dead letter queue, claim released |
| `record` | rejects with an `AggregateError` of the handler's and the queue's errors | claim released, a redelivery starts again |
| `complete` | rejects with that error | processed, claim kept until it expires |
| `release` | the same as if it had worked; the error goes to `onReleaseError` | a redelivery or replay is rejected as in progress until the claim expires |

A dead-lettered event is released and not marked as processed, because a replay carries the same `eventId`. So if
the broker delivers it again anyway, the handler runs again and can leave a second entry in the queue. An event
nobody handles is marked as processed. In an inbox whose claims expire, a claim must last longer than all the
attempts and the delays between them.

## Idempotent dispatch

`dispatchIdempotently({ headers, inbox, scope, payload, dispatch })` applies the same rule to a client request
(`src/transport/idempotency/idempotent-dispatch.ts`). The `scope` is `{ operation, userId, tenantId }`, and the
inbox id is built from a fixed prefix, the scope and the key, so another user, tenant or command that repeats a
key still runs, and a key never collides with an event id.

```mermaid
sequenceDiagram
    autonumber
    participant S as Server code
    participant F as dispatchIdempotently
    participant I as IInbox
    participant D as dispatch callback
    S->>F: headers, inbox, scope, payload, dispatch
    alt request has no key
        F->>D: dispatch()
        F-->>S: dispatched true, result
    else request has a key
        F->>I: claim(id of scope and key)
        alt already processed
            alt same payload hash
                F-->>S: dispatched false, original result
            else another payload
                F-->>S: IdempotencyKeyReusedException, 422
            end
        else in progress
            F-->>S: MessageInProgressException, 409
        else claimed
            F->>D: dispatch()
            alt dispatch fails
                F->>I: release(id, token)
                F-->>S: same error
            else dispatch succeeds
                F->>I: complete(id, token, payload hash and result)
                F-->>S: dispatched true, result
            end
        end
    end
```

The header name is matched in any casing, and an empty value counts as no key. The result of the first
request is stored with a SHA-256 of the payload JSON, not the payload, so a repeated request gets it back; it
must survive the adapter's serialization and is kept as long as the key. With a key, the payload must be JSON data: a `Map`,
a `Set`, `NaN` or an infinite number in it throws a `TypeError` before the command runs, because JSON writes
different ones alike. Two simultaneous requests with one key and scope run the command once.
If `complete` fails, the request rejects although the command ran, and the key stays claimed, so a retry does
not run it again until the claim expires.

## Failure summary

| Failure | Raised by | Where it surfaces | Code |
|---|---|---|---|
| No handler for the command class | `InMemoryCommandBus.dispatch` | rejected promise | `HANDLER_NOT_FOUND` |
| No handler for the query class | `InMemoryQueryBus.ask` | rejected promise | `HANDLER_NOT_FOUND` |
| Second handler for a command or query class | `register` | thrown synchronously at wiring time | `HANDLER_ALREADY_REGISTERED` |
| Handler throws | the handler | rejected `dispatch` / `ask` / `publish`, unwrapped | the handler's own code |
| Save at a stale version | `InMemoryWriteRepository.save` | rejected `save`, nothing published | `VERSION_CONFLICT` |
| `next()` called twice | the middleware chain | the operation fails | plain `Error` |
| Publication keeps failing | `OutboxRelay.relay` | rejected `relay`, entries stay pending | the publisher's error |
| Message can never be published | the application's `IMessagePublisher` | dead letter queue | `MESSAGE_REJECTED` |
| Append outside a unit of work | `InMemoryOutbox.append` | rejected promise | `UNIT_OF_WORK_NOT_ACTIVE` |
| Duplicate while the first run is going | `DuplicateDropEventBusMiddleware`, `dispatchIdempotently` | rejected promise | `MESSAGE_IN_PROGRESS` |
| Key reused with another payload | `dispatchIdempotently` | rejected promise | `IDEMPOTENCY_KEY_REUSED` |
| Consumer handler throws | `InMemoryMessageConsumer.deliver` | rejected `deliver`, no retry | the handler's error |
| Consumer handler keeps failing | `MessageConsumerPipeline.deliver` | dead letter queue, `deliver` resolves | the handler's error |

## See also

[Overview](README.md) · [Glossary](../../glossary.md) ·
[ADR-0002](../../decisions/0002-buses-are-application-ports-with-in-memory-adapters.md) ·
[ADR-0003](../../decisions/0003-handlers-fail-with-typed-exceptions.md) ·
[ADR-0014](../../decisions/0014-buses-take-middleware-and-carry-an-execution-context.md) ·
[ADR-0016](../../decisions/0016-integration-events-travel-through-an-outbox-and-an-inbox.md) ·
[ADR-0020](../../decisions/0020-transport-and-presentation-edges.md) ·
[ADR-0024](../../decisions/0024-the-inbox-claims-a-message-before-the-work-runs.md)

## Open questions

- What retries should a real event bus give a handler that throws, and is "stop the batch" the behaviour an
  application inherits? `TBD (owner: Javier Plaza Sisqués)`
