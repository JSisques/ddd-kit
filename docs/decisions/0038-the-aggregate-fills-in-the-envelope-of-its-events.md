# ADR-0038: The aggregate fills in the envelope of its events

- **Status:** Accepted, replaces the clock row of [ADR-0012](0012-entities-event-envelope-and-an-injected-clock.md) for `occurredAt`
- **Date:** 2026-12-28

## Decision

| What | Decision |
|------|----------|
| Record an event | `record(EventClass, data)`, and `apply(EventClass, data)` in an event-sourced aggregate. The data of another event does not compile |
| `aggregateId` | The id of the aggregate as text: the plain value of a simple id, or JSON with sorted keys for an id with several values |
| `aggregateType` | `this.constructor.name` |
| `aggregateVersion` | `this.version + 1` |
| `occurredAt` | The current time. This is the only place where the domain reads the clock |
| Other fields | As `generateEventMetadata` fills them. The repository still stamps `correlationId` and `causationId` when it saves |
| Event class | `DomainEvent<TData>` has a public constructor, `(metadata, data)`. A class only declares its `EVENT_NAME` and the type of its data |
| Event without data | `DomainEvent<undefined>`, recorded with `record(EventClass)` |
| Stored event | An event store builds it with the same constructor and its original envelope |

## Context

Every aggregate wrote the whole envelope by hand, and every event class repeated a constructor to pass it on ([#483](https://github.com/JSisques/ddd-kit/issues/483)). The aggregate already knows its id, its class and its version, and a forgotten `+ 1` compiled. The time was a parameter of methods that had no rule about it.

- **The repository stamps `occurredAt` when it saves:** the event has no time until then, although its type says that it does, and every repository needs a clock.
- **Keep `record(event)` and add a helper for the metadata:** each event keeps its constructor, and there are two ways to do the same.
- **Leave it to each project:** every aggregate of every project repeats it.

## Consequences

- Breaking change: every event class, and every call to `record` and `apply`. The [README](../../README.md#events) says how to migrate.
- A date that belongs to the model, such as `createdAt`, or that takes part in a rule, such as `needsWatering(now)`, still comes from the application through `IClock`.
- A test that checks `occurredAt` uses fake timers.
- `apply` no longer throws `RangeError` for a wrong `aggregateVersion`: the caller cannot give one. The event store still checks it.
- `aggregateType` is the name of the class, so renaming the class changes it in the new events, and a minifier has to keep class names.
- The format of `aggregateId` is stored with the events, so it must not change.
