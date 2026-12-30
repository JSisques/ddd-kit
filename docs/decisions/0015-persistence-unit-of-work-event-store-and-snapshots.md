# ADR-0015: Persistence goes through a unit of work, a mapper, an event store and snapshots

- **Status:** Accepted
- **Date:** 2026-12-14

## Decision

| What | Decision |
|------|----------|
| Persistence mapper | An `IPersistenceMapper<TAggregate, TModel>` contract with `toDomain(model)` and `toPersistence(aggregate)`. The aggregate is never the stored model |
| Unit of work | An `IUnitOfWork.run(work)` port and a command-bus middleware that wraps each command in it. The aggregate and its outbox entries are stored in one transaction |
| Event-sourced aggregate | `EventSourcedAggregateRoot` extends `AggregateRoot`: `apply(event)` changes the state and records the event, and rehydration replays the history to rebuild the state and the version |
| Event store | `append(stream, events, expectedVersion)` throws `VersionConflictException` on a mismatch; `read(stream, fromVersion)`; `readAll(afterPosition)` reads every stream in one global order |
| Event-sourced repository | A generic `EventSourcedRepository` reads the stream, rehydrates and appends the new events |
| Snapshots | An `ISnapshotStore` port and a snapshot policy (for example every N events). The repository loads from the latest snapshot and replays only the events after it |
| Not chosen | Upcasters for old `schemaVersion` events |

Each port ships with an in-memory implementation.

## Context

The owner keeps the aggregate apart from what the database stores (2026-12-14): a state-stored aggregate goes through a mapper, and an event-sourced one stores only events. How an aggregate changes on each event is a business rule, so `apply` lives in the domain. `sisques-labs/nestjs-kit` only appended to KurrentDB and swallowed failures: no read side, no snapshots.

## Consequences

- An aggregate chooses its model: state-stored with `AggregateRoot` and a mapper, or event-sourced with `EventSourcedAggregateRoot`.
- `readAll` feeds the projections of [ADR-0019](0019-projections-rebuild-from-the-global-stream-sagas-wait-for-design.md). Its bound is exclusive, so a projection resumes with `readAll(checkpoint)` and applies each event once (decided in issue [#172](https://github.com/JSisques/ddd-kit/issues/172)).
- Every method of `IEventStore` and `ISnapshotStore` returns a `Promise`, so applications can back them with a real database, and the repository awaits them (decided in issue [#168](https://github.com/JSisques/ddd-kit/issues/168)).
- `EventSourcedRepository` requires an `aggregateType` and puts it in the stream name, so two types that share an id and a store have separate streams and snapshots (decided in issue [#171](https://github.com/JSisques/ddd-kit/issues/171)).
- The mapper ships in `0.3.0`; the rest ships in `0.4.0`.
- Each `InMemoryUnitOfWork.run` owns its scope, carried with `AsyncLocalStorage`. A nested run joins the outer one: nothing commits until the outer run succeeds, and a nested run that throws discards only its own changes (decided in issue #167).
- The in-memory repository, event store and snapshot store take an optional unit of work. Inside a run their writes are stored at commit or not at all, versions are checked again then, and domain events are published after the commit (decided in issue [#177](https://github.com/JSisques/ddd-kit/issues/177)).
- When publishing fails after a save, the aggregate stays stored. Saving the same instance again publishes its events again; an event that must not be lost goes through the outbox of [ADR-0016](0016-integration-events-travel-through-an-outbox-and-an-inbox.md), in the same unit of work (decided in issue [#178](https://github.com/JSisques/ddd-kit/issues/178)).
- `apply` is protected and `restoreVersion` is a static method of `AggregateRoot`, so an aggregate offers its application code no way to apply an event or change its version outside its business methods (decided in issue [#234](https://github.com/JSisques/ddd-kit/issues/234)).
- `delete` takes the aggregate, checks its version and publishes its events (decided in issue [#187](https://github.com/JSisques/ddd-kit/issues/187)). It is part of `IWriteRepository`. #187 gave it its own port, `IDeleteRepository`, because an event store cannot delete, but that is the only such case and every other application had to join two ports. `EventSourcedRepository` implements `Omit<IWriteRepository, 'delete'>`, so calling `delete` on it still does not compile (decided in issue [#484](https://github.com/JSisques/ddd-kit/issues/484)).
- A snapshot carries the `schemaVersion` of its state. The repository ignores one with another version, and one it cannot load or restore, and replays the whole stream (decided in issues [#183](https://github.com/JSisques/ddd-kit/issues/183) and [#184](https://github.com/JSisques/ddd-kit/issues/184)).
