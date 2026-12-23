import { describe, expect, it } from 'vitest';

import type { IExecutionContext } from '../../application/execution-context/execution-context.js';
import {
  currentExecutionContext,
  runWithMessage,
} from '../../application/execution-context/execution-context-store.js';
import { generateIntegrationEvent } from '../../application/events/integration-event.js';
import { AggregateRoot } from '../../domain/aggregate-root/aggregate-root.js';
import { EventSourcedAggregateRoot } from '../../domain/aggregate-root/event-sourced-aggregate-root.js';
import { DomainEvent, generateEventMetadata } from '../../domain/events/domain-event.js';
import { VersionConflictException } from '../../domain/repositories/version-conflict.exception.js';
import { UuidValueObject } from '../../domain/value-objects/uuid/uuid.value-object.js';
import { InMemoryEventBus } from '../buses/in-memory-event-bus.js';
import { InMemoryOutbox } from '../messaging/in-memory-outbox.js';
import { InMemoryWriteRepository } from '../repositories/in-memory-write-repository.js';
import { EventSourcedRepository } from './event-sourced-repository.js';
import { EveryNEventsSnapshotPolicy } from './every-n-events-snapshot-policy.js';
import { InMemoryEventStore } from './in-memory-event-store.js';
import { InMemorySnapshotStore } from './in-memory-snapshot-store.js';
import { InMemoryUnitOfWork } from './in-memory-unit-of-work.js';

const ID_A = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
const ID_B = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c';
const STREAM = `Counter:string:${ID_A}`;
const KEY = `string:${ID_A}`;

class CounterIncremented extends DomainEvent {
  static readonly EVENT_NAME = 'COUNTER_INCREMENTED';

  constructor(
    readonly value: number,
    aggregateId: string,
    aggregateVersion: number,
  ) {
    super(
      generateEventMetadata({
        occurredAt: new Date('2026-01-01T00:00:00Z'),
        aggregateId,
        aggregateType: 'Counter',
        aggregateVersion,
      }),
    );
  }
}

class Counter extends EventSourcedAggregateRoot<UuidValueObject> {
  value = 0;

  protected handleChange(event: DomainEvent): void {
    if (event instanceof CounterIncremented) this.value += event.value;
  }

  incrementBy(value: number): void {
    this.apply(new CounterIncremented(value, this.id.value, this.version + 1));
  }
}

class Total extends AggregateRoot<UuidValueObject> {
  constructor(
    id: UuidValueObject,
    public value = 0,
    version = 0,
  ) {
    super(id, version);
  }

  add(value: number): void {
    this.value += value;
    this.record(new CounterIncremented(value, this.id.value, this.version + 1));
  }
}

const id = () => new UuidValueObject(ID_A);
const failure = new Error('work failed');

function counter(...increments: number[]): Counter {
  const aggregate = new Counter(id());
  for (const value of increments) aggregate.incrementBy(value);
  return aggregate;
}

function total(value: number, aggregateId = ID_A): Total {
  const aggregate = new Total(new UuidValueObject(aggregateId));
  aggregate.add(value);
  return aggregate;
}

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

function setup() {
  const unitOfWork = new InMemoryUnitOfWork();
  const eventStore = new InMemoryEventStore(unitOfWork);
  const snapshotStore = new InMemorySnapshotStore(unitOfWork);
  const outbox = new InMemoryOutbox(unitOfWork);
  const eventBus = new InMemoryEventBus();
  const published: number[] = [];
  eventBus.subscribe(CounterIncremented, {
    handle: async (event) => {
      published.push(event.value);
    },
  });
  const sourced = new EventSourcedRepository<UuidValueObject, Counter>({
    aggregateType: 'Counter',
    eventStore,
    create: (aggregateId) => new Counter(aggregateId),
    snapshot: {
      store: snapshotStore,
      policy: new EveryNEventsSnapshotPolicy(1),
      serialize: (aggregate) => aggregate.value,
      restore: (aggregate, state) => {
        aggregate.value = state as number;
      },
    },
  });
  const stored = new InMemoryWriteRepository<UuidValueObject, Total, { id: string; value: number }>({
    eventBus,
    unitOfWork,
    toSnapshot: (aggregate) => ({ id: aggregate.id.value, value: aggregate.value }),
    fromSnapshot: (snapshot, version) => new Total(new UuidValueObject(snapshot.id), snapshot.value, version),
  });
  return { unitOfWork, eventStore, snapshotStore, outbox, eventBus, published, sourced, stored };
}

const integrationEvent = generateIntegrationEvent({
  name: 'counter.incremented',
  version: 1,
  occurredAt: new Date('2026-01-01T00:00:00Z'),
  payload: {},
});

describe('repositories in a unit of work', () => {
  it('stores, publishes and appends nothing when the work throws', async () => {
    const { unitOfWork, eventStore, snapshotStore, outbox, published, sourced, stored } = setup();

    await expect(
      unitOfWork.run(async () => {
        await sourced.save(counter(1));
        await stored.save(total(2));
        await outbox.append(integrationEvent);
        throw failure;
      }),
    ).rejects.toBe(failure);

    await expect(eventStore.read(STREAM, 0)).resolves.toEqual([]);
    await expect(eventStore.readAll(0)).resolves.toEqual([]);
    await expect(snapshotStore.load(STREAM)).resolves.toBeNull();
    await expect(sourced.findById(id())).resolves.toBeNull();
    await expect(stored.findById(id())).resolves.toBeNull();
    await expect(outbox.readPending()).resolves.toEqual([]);
    expect(published).toEqual([]);
  });

  it('stores everything and publishes once, only after the commit', async () => {
    const { unitOfWork, eventStore, snapshotStore, outbox, published, sourced, stored } = setup();
    const aggregate = total(2);

    await unitOfWork.run(async () => {
      await sourced.save(counter(1));
      await stored.save(aggregate);
      await outbox.append(integrationEvent);
      expect(published).toEqual([]);
      expect(aggregate.peekDomainEvents()).toEqual([]);
    });

    expect((await eventStore.readAll(0)).map((entry) => entry.position)).toEqual([1]);
    expect((await snapshotStore.load(STREAM))?.version).toBe(1);
    expect((await sourced.findById(id()))?.value).toBe(1);
    expect((await stored.findById(id()))?.version).toBe(1);
    await expect(outbox.readPending()).resolves.toHaveLength(1);
    expect(published).toEqual([2]);
  });

  it('reads its own writes inside the run, which nobody else sees', async () => {
    const { unitOfWork, eventStore, snapshotStore, sourced, stored } = setup();
    const written = deferred();
    const release = deferred();

    const unit = unitOfWork.run(async () => {
      await sourced.save(counter(1));
      await stored.save(total(2));
      expect((await eventStore.read(STREAM, 0)).map((event) => event.aggregateVersion)).toEqual([1]);
      expect((await snapshotStore.load(STREAM))?.version).toBe(1);
      expect((await sourced.findById(id()))?.value).toBe(1);
      expect((await stored.findById(id()))?.value).toBe(2);
      await expect(eventStore.readAll(0)).resolves.toEqual([]);
      written.resolve();
      await release.promise;
    });
    await written.promise;

    await expect(eventStore.read(STREAM, 0)).resolves.toEqual([]);
    await expect(snapshotStore.load(STREAM)).resolves.toBeNull();
    await expect(sourced.findById(id())).resolves.toBeNull();
    await expect(stored.findById(id())).resolves.toBeNull();
    await unitOfWork.run(async () => {
      await expect(stored.findById(id())).resolves.toBeNull();
      await expect(sourced.findById(id())).resolves.toBeNull();
    });
    release.resolve();
    await unit;
  });

  it('saves twice in one run, reloading the state-stored aggregate, and publishes each event once', async () => {
    const { unitOfWork, eventStore, published, sourced, stored } = setup();

    await unitOfWork.run(async () => {
      const events = counter(1);
      await sourced.save(events);
      events.incrementBy(2);
      await sourced.save(events);
      await stored.save(total(3));
      const reloaded = await stored.findById(id());
      reloaded?.add(4);
      await stored.save(reloaded as Total);
    });

    expect((await eventStore.read(STREAM, 0)).map((event) => event.aggregateVersion)).toEqual([1, 2]);
    expect((await stored.findById(id()))?.version).toBe(2);
    expect((await stored.findById(id()))?.value).toBe(7);
    expect(published).toEqual([3, 4]);
  });

  it('saves the same state-stored instance twice in one run', async () => {
    const { unitOfWork, stored, published } = setup();
    const aggregate = total(1);

    await unitOfWork.run(async () => {
      await stored.save(aggregate);
      aggregate.add(2);
      await stored.save(aggregate);
    });

    expect(await stored.findById(id())).toMatchObject({ value: 3, version: 2 });
    expect(aggregate.version).toBe(2);
    expect(published).toEqual([1, 2]);
  });

  it('rejects a stale save against a write staged in the same run', async () => {
    const { unitOfWork, sourced, stored } = setup();

    await unitOfWork.run(async () => {
      await sourced.save(counter(1));
      await stored.save(total(1));
      await expect(sourced.save(counter(2))).rejects.toBeInstanceOf(VersionConflictException);
      await expect(stored.save(total(2))).rejects.toMatchObject({ storedVersion: 1, attemptedVersion: 0 });
    });

    expect((await stored.findById(id()))?.value).toBe(1);
  });

  it.each(['state-stored', 'event-sourced'])(
    'rejects the second of two overlapping %s units at commit and stores nothing of it',
    async (kind) => {
      const { unitOfWork, eventStore, outbox, published, sourced, stored } = setup();
      const staged = deferred();
      const release = deferred();
      const save = (value: number) =>
        kind === 'state-stored' ? stored.save(total(value)) : sourced.save(counter(value));

      const late = unitOfWork.run(async () => {
        await stored.save(total(9, ID_B));
        await save(2);
        await outbox.append(integrationEvent);
        staged.resolve();
        await release.promise;
      });
      await staged.promise;
      await unitOfWork.run(() => save(1));
      release.resolve();

      await expect(late).rejects.toMatchObject({ code: 'VERSION_CONFLICT', storedVersion: 1, attemptedVersion: 0 });
      await expect(stored.findById(new UuidValueObject(ID_B))).resolves.toBeNull();
      await expect(outbox.readPending()).resolves.toEqual([]);
      if (kind === 'state-stored') {
        expect((await stored.findById(id()))?.value).toBe(1);
        expect(published).toEqual([1]);
      } else {
        expect((await eventStore.readAll(0)).map((entry) => (entry.event as CounterIncremented).value)).toEqual([1]);
        expect(published).toEqual([]);
      }
    },
  );

  it.each(['state-stored', 'event-sourced'])(
    'rejects two sibling nested runs writing the same %s aggregate',
    async (kind) => {
      const { unitOfWork, eventStore, stored, sourced } = setup();
      const save = (value: number) =>
        unitOfWork.run(() => (kind === 'state-stored' ? stored.save(total(value)) : sourced.save(counter(value))));

      await expect(unitOfWork.run(() => Promise.all([save(1), save(2)]))).rejects.toBeInstanceOf(
        VersionConflictException,
      );

      await expect(stored.findById(id())).resolves.toBeNull();
      await expect(eventStore.readAll(0)).resolves.toEqual([]);
    },
  );

  it('discards only the writes of a nested run that throws', async () => {
    const { unitOfWork, eventStore, published, sourced, stored } = setup();

    await unitOfWork.run(async () => {
      const events = counter(1);
      await sourced.save(events);
      await unitOfWork
        .run(async () => {
          await stored.save(total(5));
          // The nested run sees what the outer one staged.
          expect((await sourced.findById(id()))?.value).toBe(1);
          events.incrementBy(2);
          await sourced.save(events);
          throw failure;
        })
        .catch(() => undefined);
      await expect(stored.findById(id())).resolves.toBeNull();
      expect((await sourced.findById(id()))?.value).toBe(1);
    });

    expect((await eventStore.read(STREAM, 0)).map((event) => event.aggregateVersion)).toEqual([1]);
    await expect(stored.findById(id())).resolves.toBeNull();
    expect(published).toEqual([]);
  });

  it('keeps the earlier snapshot when a later one is rolled back', async () => {
    const { unitOfWork, snapshotStore, sourced } = setup();
    await sourced.save(counter(1));

    await expect(
      unitOfWork.run(async () => {
        const loaded = await sourced.findById(id());
        loaded?.incrementBy(2);
        await sourced.save(loaded as Counter);
        throw failure;
      }),
    ).rejects.toBe(failure);

    expect((await snapshotStore.load(STREAM))?.version).toBe(1);
    expect((await sourced.findById(id()))?.value).toBe(1);
  });

  it('stages a delete and publishes its events only after the commit', async () => {
    const { unitOfWork, published, stored } = setup();
    await stored.save(total(1));
    const load = async (): Promise<Total> => (await stored.findById(id())) as Total;

    await expect(
      unitOfWork.run(async () => {
        const loaded = await load();
        loaded.add(5);
        await stored.delete(loaded);
        await expect(stored.findById(id())).resolves.toBeNull();
        throw failure;
      }),
    ).rejects.toBe(failure);
    expect((await stored.findById(id()))?.value).toBe(1);
    expect(published).toEqual([1]);

    await unitOfWork.run(async () => {
      await stored.delete(await load());
      await stored.save(total(3));
    });
    expect((await stored.findById(id()))?.value).toBe(3);

    await unitOfWork.run(async () => {
      const loaded = await load();
      loaded.add(4);
      await stored.delete(loaded);
      expect(published).toEqual([1, 3]);
    });
    await expect(stored.findById(id())).resolves.toBeNull();
    expect(published).toEqual([1, 3, 4]);
  });

  it('rejects a staged delete when another write got there first', async () => {
    const { unitOfWork, stored } = setup();
    await stored.save(total(1));
    const staged = deferred();
    const release = deferred();

    const late = unitOfWork.run(async () => {
      await stored.delete((await stored.findById(id())) as Total);
      staged.resolve();
      await release.promise;
    });
    await staged.promise;
    const loaded = await stored.findById(id());
    await stored.save(loaded as Total);
    release.resolve();

    await expect(late).rejects.toMatchObject({ code: VersionConflictException.CODE, message: expect.stringContaining(KEY) });
    expect((await stored.findById(id()))?.version).toBe(2);
  });

  it('stamps the events at save time and publishes them in that message context', async () => {
    const { unitOfWork, eventBus, stored } = setup();
    const context = { correlationId: 'corr-1', causationId: null, userId: 'user-1', tenantId: 'tenant-1' };
    const seen: (IExecutionContext | undefined)[] = [];
    const correlations: string[] = [];
    eventBus.subscribe(CounterIncremented, {
      handle: async (event) => {
        seen.push(currentExecutionContext());
        correlations.push(event.correlationId);
      },
    });

    await unitOfWork.run(async () => {
      await runWithMessage({ context, messageId: 'message-1' }, () => stored.save(total(1)));
    });

    expect(correlations).toEqual(['corr-1']);
    expect(seen).toEqual([{ ...context, causationId: 'message-1' }]);
  });

  it('rejects run() when a publish fails, keeping the state and running the other publishes', async () => {
    const { unitOfWork, eventBus, published, stored } = setup();
    const publishFailure = new Error('handler failed');
    eventBus.subscribe(CounterIncremented, {
      handle: async (event) => {
        if (event.value === 1) throw publishFailure;
      },
    });

    await expect(
      unitOfWork.run(async () => {
        await stored.save(total(1));
        await stored.save(total(2, ID_B));
      }),
    ).rejects.toBe(publishFailure);

    expect((await stored.findById(id()))?.value).toBe(1);
    expect((await stored.findById(new UuidValueObject(ID_B)))?.value).toBe(2);
    expect(published).toEqual([1, 2]);
  });

  it('writes at once outside any run, even with a unit of work configured', async () => {
    const { eventStore, snapshotStore, published, sourced, stored } = setup();
    const aggregate = total(2);

    await sourced.save(counter(1));
    await stored.save(aggregate);

    await expect(eventStore.readAll(0)).resolves.toHaveLength(1);
    expect((await snapshotStore.load(STREAM))?.version).toBe(1);
    expect((await stored.findById(id()))?.value).toBe(2);
    expect(published).toEqual([2]);
    expect(aggregate.peekDomainEvents()).toEqual([]);
  });

  it('writes at once inside a run when the adapters have no unit of work', async () => {
    const unitOfWork = new InMemoryUnitOfWork();
    const eventStore = new InMemoryEventStore();
    const snapshotStore = new InMemorySnapshotStore();

    await expect(
      unitOfWork.run(async () => {
        await eventStore.append(STREAM, counter(1).peekDomainEvents(), 0);
        await snapshotStore.save({ stream: STREAM, version: 1, schemaVersion: 1, state: 1, takenAt: new Date() });
        throw failure;
      }),
    ).rejects.toBe(failure);

    await expect(eventStore.readAll(0)).resolves.toHaveLength(1);
    await expect(snapshotStore.load(STREAM)).resolves.not.toBeNull();
  });
});
