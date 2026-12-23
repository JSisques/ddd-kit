---
title: Aggregates and events — flows
owner: Javier Plaza Sisqués
sources:
  - src/domain/aggregate-root/**
  - src/domain/events/**
  - src/domain/repositories/**
  - src/application/persistence/**
  - src/application/projections/**
  - src/infrastructure/persistence/**
  - src/infrastructure/repositories/in-memory-write-repository.ts
  - src/infrastructure/execution-context/stamp-event-envelopes.ts
verified: 0d96693
status: current
---

# Flows

## Save a state-stored aggregate

```mermaid
sequenceDiagram
    autonumber
    participant H as Application code
    participant R as InMemoryWriteRepository
    participant B as IEventBus

    H->>R: save(aggregate)
    alt aggregate.version differs from the stored version (0 if never stored)
        R-->>H: VersionConflictException, nothing stored or published
    else versions match
        R->>R: snapshot = toSnapshot(aggregate)
        R->>R: stamp the events with the handled message, if any
        R->>R: store snapshot at version + 1
        R->>R: AggregateRoot.restoreVersion(aggregate, version + 1)
        R->>B: publish(peekDomainEvents())
        alt a handler throws
            B-->>R: rejects
            R-->>H: error, aggregate stays stored and keeps its events for another save
        else all handlers succeed
            B-->>R: resolved
            R->>R: aggregate.clearDomainEvents(events.length)
            R-->>H: resolved
        end
    end
```

This is the flow without a unit of work, or outside a run. Inside a run of its `unitOfWork`, `save` checks the
version, stages the snapshot and clears the events. The outermost run stores it at commit and publishes
afterwards: see [Run a command in a unit of work](#run-a-command-in-a-unit-of-work).

`delete(aggregate)` follows the same flow, but removes the aggregate and sets the instance back to version 0.

The instance takes the stored version, so it can be changed and saved again without a reload.

If the publish fails, see [how to recover the events](README.md#when-a-publish-fails-after-a-save).

On a conflict the caller reloads and retries, or gives up. `findById` builds a new instance with `fromSnapshot`,
or returns `null`. `save` makes one attempt. Retries are in [resilience](../resilience/README.md), and reliable
delivery through the outbox is in [messaging](../messaging/README.md).

## Load an event-sourced aggregate

```mermaid
sequenceDiagram
    autonumber
    participant H as Application code
    participant R as EventSourcedRepository
    participant S as ISnapshotStore
    participant E as IEventStore
    participant A as EventSourcedAggregateRoot

    H->>R: findById(id)
    R->>S: load(stream), only when snapshots are configured
    alt snapshot found
        R->>A: create, restore(state), restoreVersion
        R->>E: read(stream, version + 1)
        R->>A: rehydrate(later events)
        R-->>H: aggregate
    else no snapshot, another schemaVersion, or it cannot be loaded or restored
        R->>E: read(stream, 0)
        alt no events
            R-->>H: null
        else events
            R->>A: create, rehydrate(events)
            R-->>H: aggregate
        end
    end
```

When you change the shape of the serialized state, raise `snapshot.schemaVersion`. A stored snapshot with another
version is ignored: the aggregate loads by full replay, and the next save that is due replaces the snapshot.

A snapshot is only an optimisation: an error from `load` or `restore` goes to `onSnapshotError` and the whole
stream is replayed on a new instance. Errors from `read` or `handleChange` reach the caller.

## Save an event-sourced aggregate

```mermaid
sequenceDiagram
    autonumber
    participant H as Application code
    participant R as EventSourcedRepository
    participant E as IEventStore
    participant S as ISnapshotStore

    H->>R: save(aggregate)
    R->>R: stamp the events with the handled message, if any
    R->>E: append(stream, events, version - events.length)
    alt append rejects, for example with VersionConflictException
        E-->>H: same error, events stay on the aggregate
    else appended
        R->>R: aggregate.clearDomainEvents(events.length)
        opt snapshots configured and the policy says so
            R->>S: save(snapshot)
        end
        R-->>H: resolved
    end
```

The expected version is right only if every recorded event went through `apply`. The snapshot step runs after
the events are stored, so its errors never fail the save. They go to `onSnapshotError` when configured, and a
failure of that hook is swallowed too. The policy receives `version` minus the last snapshot's version.

The repository awaits both stores. An event recorded on the aggregate while `append` is pending stays in the
buffer for the next save, and no snapshot is taken until the buffer is empty.

When the stores have a unit of work, inside a run "appended" and "save(snapshot)" mean staged: they are stored
at commit, or not at all.

## Run a command in a unit of work

```mermaid
sequenceDiagram
    autonumber
    participant B as Command bus
    participant M as UnitOfWorkCommandBusMiddleware
    participant U as InMemoryUnitOfWork
    participant H as Command handler

    B->>M: handle(command, next)
    M->>U: run(next)
    U->>H: execute
    H->>U: registerChange(change), through an adapter
    alt handler throws
        U-->>B: same error, registered changes discarded
    else handler succeeds
        U->>U: run every check
        alt a check throws, for example VersionConflictException
            U-->>B: same error, nothing applied
        else all checks pass
            U->>U: run commits in registration order
            U->>U: await every afterCommit, which publishes domain events
            U-->>B: result, or the afterCommit errors
        end
    end
```

A commit that throws stops the remaining ones, runs no `afterCommit` and does not undo the earlier ones. An `afterCommit` that fails
does not stop the next ones; several errors arrive as an `AggregateError`. See
[what the unit of work covers](README.md).

## Consume and rebuild a projection

```mermaid
sequenceDiagram
    autonumber
    participant H as Application code
    participant E as IEventStore
    participant P as IProjection

    opt rebuild
        H->>P: rebuild()
        P->>P: clear read model, checkpoint = 0
    end
    H->>E: readAll(checkpoint)
    E-->>H: stored events in global order
    H->>P: project(events)
    P->>P: update read model, move checkpoint
```

The application drives this loop and awaits each call before the next one, so batches never overlap and a
failed write reaches it. `rebuild` only clears and resets. It reads nothing by itself. Only
event-sourced aggregates are in the global stream, so only they can feed a rebuild. `readAll` excludes the
position it is given, so resuming from the checkpoint does not deliver the last consumed event again.
