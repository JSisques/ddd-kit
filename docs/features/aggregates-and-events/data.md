---
title: Aggregates and events — data model
owner: Javier Plaza Sisqués
sources:
  - src/domain/entity/**
  - src/domain/aggregate-root/**
  - src/domain/events/**
  - src/infrastructure/repositories/in-memory-write-repository.ts
  - src/infrastructure/repositories/storage-key.ts
  - src/infrastructure/persistence/in-memory-event-store.ts
  - src/infrastructure/persistence/in-memory-snapshot-store.ts
  - src/infrastructure/persistence/event-sourced-repository.ts
  - src/infrastructure/persistence/in-memory-unit-of-work.ts
  - src/infrastructure/execution-context/stamp-event-envelopes.ts
verified: 0d96693
status: current
---

# Data model

The kit is a library with no database schema. These are the values it keeps in memory and hands to adapters.

```mermaid
classDiagram
    class Entity {
        id
    }
    class AggregateRoot {
        version
        events
    }
    class DomainEvent {
        eventId
        aggregateId
        aggregateVersion
        data
    }
    class IStoredEvent {
        event
        position
    }
    class ISnapshot {
        stream
        version
        schemaVersion
        state
        takenAt
    }
    Entity <|-- AggregateRoot
    AggregateRoot <|-- EventSourcedAggregateRoot
    AggregateRoot --> DomainEvent : records
    IStoredEvent --> DomainEvent : wraps
    ISnapshot ..> EventSourcedAggregateRoot : restores
```

## Data dictionary

### Aggregate (`src/domain/aggregate-root/`)

| Field | Meaning | Valid values | Written by |
|---|---|---|---|
| `id` | Identity | A value object | Constructor |
| `version` | Concurrency token | Starts at 0 | Constructor. `apply` and `rehydrate` on event-sourced aggregates. Repositories call the static `AggregateRoot.restoreVersion(aggregate, version)` after storing or deleting a state-stored aggregate (a delete sets 0) or loading a snapshot |
| `events` (private) | Recorded, not yet handed over | | `record`. Emptied by `clearDomainEvents`, which the repositories call after a successful save or delete, or once the write is staged in a unit of work. `clearDomainEvents(count)` removes only the oldest `count` |

### Event envelope (`src/domain/events/domain-event.ts`)

`record` and `apply` fill it in.

| Field | Meaning | Value |
|---|---|---|
| `eventId` | Identifies the event | A new UUID v7 |
| `schemaVersion` | Version of the envelope schema | `DEFAULT_EVENT_SCHEMA_VERSION` (1) |
| `correlationId` | Groups the events of one business operation | A new UUID v7 |
| `causationId` | Message that caused the event | `null` |
| `aggregateId` | Producer | The plain value of the id, or JSON with sorted keys when it has several values |
| `aggregateType` | Class of the producer | The class name of the aggregate |
| `aggregateVersion` | Version of the aggregate after the event | `version + 1` |
| `occurredAt` | When it happened. The event keeps a copy, and its constructor throws `TypeError` for an invalid date | The current time |

`generateEventMetadata` requires the last four from its caller and gives the others the values above.

Each subclass declares `static readonly EVENT_NAME`, the stable name for serialization, and the type of its `data`.
Both write repositories overwrite `correlationId` and `causationId` on `save` while a message is being handled
([messaging](../messaging/README.md)), so a save rejects with `TypeError`, storing nothing, when a recorded event
is frozen. `causationId` stays as recorded when the handled message has no id. `InMemoryWriteRepository.delete`
stamps the events in the same way.

In an event-sourced aggregate `apply` advances the version with each event, so their versions are consecutive.
The event store takes a stream's version from its last event, so `append` rejects with `RangeError`, storing
nothing, a batch whose versions are not consecutive from `expectedVersion + 1`. In a state-stored aggregate
`record` does not advance the version and each save stores `version + 1` once, so every event recorded before
one save carries that same `version + 1`.

### Stored records

| Record | Fields | Notes |
|---|---|---|
| State-stored aggregate | `snapshot`, `version` | `snapshot` is whatever `toSnapshot` returns, kept as is. Each save stores `version + 1` |
| Stream | Events in append order | Stream version is the last event's `aggregateVersion`, or 0 |
| `IStoredEvent` | `event`, `position` | `position` is monotonic across streams and greater than 0, starting at 1 in `InMemoryEventStore` |
| `ISnapshot` | `stream`, `version`, `schemaVersion`, `state`, `takenAt` | One per stream. `schemaVersion` is the version of the shape of `state`, from the `snapshot.schemaVersion` option (1 by default). `state` comes from the repository's `serialize` and must be plain data: `InMemorySnapshotStore` copies it with `structuredClone` on save and on load. Replay resumes at `version + 1` |

Keys come from `storageKey(id)` (`src/infrastructure/repositories/storage-key.ts`): the type and value of a
primitive, the instant of a `Date`, or the sorted entries of a plain object. An invalid `Date` or any other object,
such as a `Map`, throws a `TypeError`. `EventSourcedRepository` names streams and snapshots
`<aggregateType>:<storageKey(id)>`, for example `Order:string:0190a1b2-…`, so two aggregate types can share an id
and a store. Changing the `aggregateType` option leaves the stored streams behind.

### Unit of work change (`src/infrastructure/persistence/in-memory-unit-of-work.ts`)

`registerChange` takes a function, used as `commit`, or an `IUnitOfWorkChange`.

| Member | Meaning |
|---|---|
| `check(earlier)` | Optional. Runs before any commit, with the changes that commit before this one. A throw discards the unit |
| `commit()` | Applies the change, in registration order. It may return a promise, which is awaited before the next change; meanwhile other code sees the unit half committed. The changes of the kit's adapters are synchronous |
| `afterCommit()` | Optional. Runs after every commit, one at a time. `InMemoryWriteRepository` publishes here |

`pendingChanges()` returns the uncommitted changes of the running scope and its outer ones, or `undefined`
outside a run.

## Retention

Nothing is pruned. `InMemoryWriteRepository.delete(aggregate)` removes one aggregate, after the same
version check as `save`, and publishes its recorded events. The event store has no delete, and
all in-memory data is lost on restart.
