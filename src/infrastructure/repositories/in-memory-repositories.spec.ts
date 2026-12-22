import { describe, expect, it } from 'vitest';

import { Command } from '../../application/commands/command.js';
import type { IExecutionContext } from '../../application/execution-context/execution-context.js';
import {
  currentExecutionContext,
  runWithMessage,
} from '../../application/execution-context/execution-context-store.js';
import { InMemoryCommandBus } from '../buses/in-memory-command-bus.js';
import { InMemoryEventBus } from '../buses/in-memory-event-bus.js';
import { AggregateRoot } from '../../domain/aggregate-root/aggregate-root.js';
import { DomainEvent, generateEventMetadata } from '../../domain/events/domain-event.js';
import { Criteria } from '../../domain/querying/criteria/criteria.js';
import { VersionConflictException } from '../../domain/repositories/version-conflict.exception.js';
import { UuidValueObject } from '../../domain/value-objects/uuid/uuid.value-object.js';
import { InMemoryReadRepository } from './in-memory-read-repository.js';
import { InMemoryWriteRepository } from './in-memory-write-repository.js';

const ID_A = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
const ID_B = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c';

class IncrementCounter extends Command {}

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

class Counter extends AggregateRoot<UuidValueObject> {
  constructor(
    id: UuidValueObject,
    public value: number,
    version = 0,
  ) {
    super(id, version);
  }

  increment(): void {
    this.value += 1;
    this.record(new CounterIncremented(this.value, this.id.value, this.version + 1));
  }
}

class PreStampedIncremented extends DomainEvent {
  static readonly EVENT_NAME = 'PRE_STAMPED_INCREMENTED';

  constructor(correlationId: string, causationId: string) {
    super(
      generateEventMetadata({
        occurredAt: new Date('2026-01-01T00:00:00Z'),
        aggregateId: ID_A,
        aggregateType: 'Counter',
        aggregateVersion: 0,
      }),
    );
    const envelope = this as { correlationId: string; causationId: string | null };
    envelope.correlationId = correlationId;
    envelope.causationId = causationId;
  }
}

class IncrementingCounter extends Counter {
  recordPreStamped(correlationId: string, causationId: string): void {
    this.record(new PreStampedIncremented(correlationId, causationId));
  }
}

interface ICounterSnapshot {
  id: string;
  value: number;
}

function setup() {
  const eventBus = new InMemoryEventBus();
  const published: number[] = [];
  eventBus.subscribe(CounterIncremented, {
    handle: async (event) => {
      published.push(event.value);
    },
  });
  const repository = new InMemoryWriteRepository<UuidValueObject, Counter, ICounterSnapshot>({
    eventBus,
    toSnapshot: (counter) => ({ id: counter.id.value, value: counter.value }),
    fromSnapshot: (snapshot, version) => new Counter(new UuidValueObject(snapshot.id), snapshot.value, version),
  });
  return { repository, published };
}

function setupEventsCapture() {
  const eventBus = new InMemoryEventBus();
  const published: DomainEvent[] = [];
  eventBus.subscribe(CounterIncremented, {
    handle: async (event) => {
      published.push(event);
    },
  });
  const repository = new InMemoryWriteRepository<UuidValueObject, Counter, ICounterSnapshot>({
    eventBus,
    toSnapshot: (counter) => ({ id: counter.id.value, value: counter.value }),
    fromSnapshot: (snapshot, version) => new Counter(new UuidValueObject(snapshot.id), snapshot.value, version),
  });
  return { repository, published };
}

describe('InMemoryWriteRepository', () => {
  it('returns null for an unknown id', async () => {
    const { repository } = setup();

    await expect(repository.findById(new UuidValueObject(ID_A))).resolves.toBeNull();
  });

  it('stores a new aggregate and reconstitutes it with the next version', async () => {
    const { repository } = setup();
    await repository.save(new Counter(new UuidValueObject(ID_A), 5));

    const found = await repository.findById(new UuidValueObject(ID_A));

    expect(found?.value).toBe(5);
    expect(found?.version).toBe(1);
  });

  it('returns a new instance each time, so changes are not saved without save()', async () => {
    const { repository } = setup();
    await repository.save(new Counter(new UuidValueObject(ID_A), 5));

    const first = await repository.findById(new UuidValueObject(ID_A));
    first?.increment();

    expect((await repository.findById(new UuidValueObject(ID_A)))?.value).toBe(5);
  });

  it('publishes the recorded events after storing, then clears them', async () => {
    const { repository, published } = setup();
    const counter = new Counter(new UuidValueObject(ID_A), 0);
    counter.increment();
    counter.increment();

    await repository.save(counter);

    expect(published).toEqual([1, 2]);
    expect(counter.peekDomainEvents()).toEqual([]);
  });

  it('saves the same instance again after changing it', async () => {
    const { repository, published } = setup();
    const counter = new Counter(new UuidValueObject(ID_A), 0);
    counter.increment();
    await repository.save(counter);

    counter.increment();
    await repository.save(counter);

    expect(counter.version).toBe(2);
    expect(published).toEqual([1, 2]);
    const found = await repository.findById(new UuidValueObject(ID_A));
    expect(found).toMatchObject({ value: 2, version: 2 });
  });

  it('publishes the events again when the same instance is saved after a failed publish', async () => {
    const eventBus = new InMemoryEventBus();
    const delivered: string[] = [];
    let brokerDown = true;
    eventBus.subscribe(CounterIncremented, {
      handle: async (event) => {
        if (brokerDown) throw new Error('publish failed');
        delivered.push(event.eventId);
      },
    });
    const repository = new InMemoryWriteRepository<UuidValueObject, Counter, ICounterSnapshot>({
      eventBus,
      toSnapshot: (counter) => ({ id: counter.id.value, value: counter.value }),
      fromSnapshot: (snapshot, version) => new Counter(new UuidValueObject(snapshot.id), snapshot.value, version),
    });
    const counter = new Counter(new UuidValueObject(ID_A), 0);
    counter.increment();
    const eventIds = counter.peekDomainEvents().map((event) => event.eventId);

    await expect(repository.save(counter)).rejects.toThrow('publish failed');
    expect(await repository.findById(new UuidValueObject(ID_A))).toMatchObject({ value: 1, version: 1 });
    brokerDown = false;
    await repository.save(counter);

    expect(delivered).toEqual(eventIds);
    expect(counter.peekDomainEvents()).toEqual([]);
    expect(await repository.findById(new UuidValueObject(ID_A))).toMatchObject({ value: 1, version: 2 });
  });

  it('keeps an event recorded while the publish is pending for the next save', async () => {
    const eventBus = new InMemoryEventBus();
    const published: number[] = [];
    const repository = new InMemoryWriteRepository<UuidValueObject, Counter, ICounterSnapshot>({
      eventBus,
      toSnapshot: (counter) => ({ id: counter.id.value, value: counter.value }),
      fromSnapshot: (snapshot, version) => new Counter(new UuidValueObject(snapshot.id), snapshot.value, version),
    });
    const counter = new Counter(new UuidValueObject(ID_A), 0);
    eventBus.subscribe(CounterIncremented, {
      handle: async (event) => {
        published.push(event.value);
        if (event.value === 1) counter.increment();
      },
    });
    counter.increment();

    await repository.save(counter);
    expect(published).toEqual([1]);
    await repository.save(counter);

    expect(published).toEqual([1, 2]);
  });

  it('leaves the version of the aggregate as it was when the save is rejected', async () => {
    const { repository } = setup();
    await repository.save(new Counter(new UuidValueObject(ID_A), 1));
    const stale = new Counter(new UuidValueObject(ID_A), 7);

    await expect(repository.save(stale)).rejects.toBeInstanceOf(VersionConflictException);

    expect(stale.version).toBe(0);
  });

  it('rejects a save from a stale copy with VersionConflictException', async () => {
    const { repository, published } = setup();
    await repository.save(new Counter(new UuidValueObject(ID_A), 0));
    const first = await repository.findById(new UuidValueObject(ID_A));
    const second = await repository.findById(new UuidValueObject(ID_A));
    first?.increment();
    second?.increment();
    await repository.save(first as Counter);

    const conflict = repository.save(second as Counter);

    await expect(conflict).rejects.toBeInstanceOf(VersionConflictException);
    await expect(conflict).rejects.toMatchObject({ code: 'VERSION_CONFLICT', storedVersion: 2, attemptedVersion: 1 });
    expect(published).toEqual([1]);
    expect(second?.peekDomainEvents()).toHaveLength(1);
  });

  it('rejects a new aggregate whose id is already stored', async () => {
    const { repository } = setup();
    await repository.save(new Counter(new UuidValueObject(ID_A), 0));

    await expect(repository.save(new Counter(new UuidValueObject(ID_A), 9))).rejects.toBeInstanceOf(
      VersionConflictException,
    );
  });

  it('rejects an aggregate with a version that was never stored', async () => {
    const { repository } = setup();

    await expect(repository.save(new Counter(new UuidValueObject(ID_A), 0, 3))).rejects.toMatchObject({
      storedVersion: 0,
      attemptedVersion: 3,
    });
  });

  it('deletes the aggregate and keeps the others', async () => {
    const { repository } = setup();
    const counter = new Counter(new UuidValueObject(ID_A), 1);
    await repository.save(counter);
    await repository.save(new Counter(new UuidValueObject(ID_B), 2));

    await repository.delete(counter);

    await expect(repository.findById(new UuidValueObject(ID_A))).resolves.toBeNull();
    expect((await repository.findById(new UuidValueObject(ID_B)))?.value).toBe(2);
  });

  it('refuses to delete from a stale copy, and keeps the newer aggregate and the recorded events', async () => {
    const { repository, published } = setup();
    await repository.save(new Counter(new UuidValueObject(ID_A), 1));
    const stale = (await repository.findById(new UuidValueObject(ID_A))) as Counter;
    const newer = (await repository.findById(new UuidValueObject(ID_A))) as Counter;
    await repository.save(newer);
    stale.increment();

    await expect(repository.delete(stale)).rejects.toMatchObject({
      code: 'VERSION_CONFLICT',
      storedVersion: 2,
      attemptedVersion: 1,
    });

    expect(await repository.findById(new UuidValueObject(ID_A))).toMatchObject({ value: 1, version: 2 });
    expect(stale.peekDomainEvents()).toHaveLength(1);
    expect(published).toEqual([]);
  });

  it('publishes the events recorded before a delete, stamped with the handled message, then clears them', async () => {
    const { repository, published } = setupEventsCapture();
    const counter = new Counter(new UuidValueObject(ID_A), 1);
    await repository.save(counter);
    counter.increment();
    const context = { correlationId: 'corr-1', causationId: null, userId: null, tenantId: null };

    await runWithMessage({ context, messageId: 'message-1' }, () => repository.delete(counter));

    expect(published).toHaveLength(1);
    expect(published[0]).toMatchObject({ value: 2, correlationId: 'corr-1', causationId: 'message-1' });
    expect(counter.peekDomainEvents()).toEqual([]);
  });

  it('publishes the events again when the same instance is deleted after a failed publish', async () => {
    const eventBus = new InMemoryEventBus();
    const delivered: number[] = [];
    let brokerDown = true;
    eventBus.subscribe(CounterIncremented, {
      handle: async (event) => {
        if (brokerDown) throw new Error('publish failed');
        delivered.push(event.value);
      },
    });
    const repository = new InMemoryWriteRepository<UuidValueObject, Counter, ICounterSnapshot>({
      eventBus,
      toSnapshot: (counter) => ({ id: counter.id.value, value: counter.value }),
      fromSnapshot: (snapshot, version) => new Counter(new UuidValueObject(snapshot.id), snapshot.value, version),
    });
    const counter = new Counter(new UuidValueObject(ID_A), 1);
    await repository.save(counter);
    counter.increment();

    await expect(repository.delete(counter)).rejects.toThrow('publish failed');
    await expect(repository.findById(new UuidValueObject(ID_A))).resolves.toBeNull();
    brokerDown = false;
    await repository.delete(counter);

    expect(delivered).toEqual([2]);
  });

  it('stamps the recorded events with the ambient context while a message is handled', async () => {
    const eventBus = new InMemoryEventBus();
    const published: DomainEvent[] = [];
    const contextsSeen: (IExecutionContext | undefined)[] = [];
    eventBus.subscribe(CounterIncremented, {
      handle: async (event) => {
        published.push(event);
        contextsSeen.push(currentExecutionContext());
      },
    });
    const repository = new InMemoryWriteRepository<UuidValueObject, Counter, ICounterSnapshot>({
      eventBus,
      toSnapshot: (counter) => ({ id: counter.id.value, value: counter.value }),
      fromSnapshot: (snapshot, version) => new Counter(new UuidValueObject(snapshot.id), snapshot.value, version),
    });
    const bus = new InMemoryCommandBus();
    bus.register(IncrementCounter, {
      execute: async () => {
        const counter = new Counter(new UuidValueObject(ID_A), 0);
        counter.increment();
        await repository.save(counter);
      },
    });
    const command = new IncrementCounter();
    const context: IExecutionContext = {
      correlationId: 'corr-1',
      causationId: null,
      userId: 'user-1',
      tenantId: 'tenant-1',
    };

    await bus.dispatch(command, context);

    expect(published).toHaveLength(1);
    expect(published[0]?.correlationId).toBe('corr-1');
    expect(published[0]?.causationId).toBe(command.id);
    expect(contextsSeen).toEqual([{ ...context, causationId: command.id }]);
  });

  it('leaves the recorded events with their generated envelope outside any handled message', async () => {
    const { repository, published } = setupEventsCapture();
    const counter = new Counter(new UuidValueObject(ID_A), 0);
    counter.increment();

    await repository.save(counter);

    expect(published).toHaveLength(1);
    expect(published[0]?.correlationId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(published[0]?.causationId).toBeNull();
  });

  it('does not erase the causation of a pre-stamped event when the handled message has no id', async () => {
    const eventBus = new InMemoryEventBus();
    const published: DomainEvent[] = [];
    eventBus.subscribe(PreStampedIncremented, {
      handle: async (event) => {
        published.push(event);
      },
    });
    const repository = new InMemoryWriteRepository<UuidValueObject, Counter, ICounterSnapshot>({
      eventBus,
      toSnapshot: (counter) => ({ id: counter.id.value, value: counter.value }),
      fromSnapshot: (snapshot, version) => new Counter(new UuidValueObject(snapshot.id), snapshot.value, version),
    });
    const counter = new IncrementingCounter(new UuidValueObject(ID_A), 0);
    counter.recordPreStamped('corr-recorded', 'cause-recorded');

    await runWithMessage({ context: { correlationId: 'corr-handled', causationId: null, userId: null, tenantId: null }, messageId: null }, () =>
      repository.save(counter),
    );

    expect(published).toHaveLength(1);
    expect(published[0]?.correlationId).toBe('corr-handled');
    expect(published[0]?.causationId).toBe('cause-recorded');
  });

  it('stores nothing when a recorded event is frozen and cannot be stamped', async () => {
    const { repository, published } = setupEventsCapture();
    const counter = new Counter(new UuidValueObject(ID_A), 0);
    counter.increment();
    counter.peekDomainEvents().forEach((event) => Object.freeze(event));

    await expect(
      runWithMessage(
        { context: { correlationId: 'corr-handled', causationId: null, userId: null, tenantId: null }, messageId: null },
        () => repository.save(counter),
      ),
    ).rejects.toThrow(TypeError);

    await expect(repository.findById(new UuidValueObject(ID_A))).resolves.toBeNull();
    expect(published).toEqual([]);
    expect(counter.version).toBe(0);
    expect(counter.peekDomainEvents()).toHaveLength(1);
  });
});

interface ICounterView {
  id: string;
  value: number;
}

describe('InMemoryReadRepository', () => {
  const create = () => new InMemoryReadRepository<string, ICounterView>({ idOf: (view) => view.id });

  it('finds a view by id, or null', async () => {
    const repository = create();
    repository.put({ id: 'a', value: 1 });

    await expect(repository.findById('a')).resolves.toEqual({ id: 'a', value: 1 });
    await expect(repository.findById('b')).resolves.toBeNull();
  });

  it('replaces the view with the same id', async () => {
    const repository = create();
    repository.put({ id: 'a', value: 1 });
    repository.put({ id: 'a', value: 2 });

    await expect(repository.findById('a')).resolves.toEqual({ id: 'a', value: 2 });
  });

  it('removes a view', async () => {
    const repository = create();
    repository.put({ id: 'a', value: 1 });
    repository.remove('a');

    await expect(repository.findById('a')).resolves.toBeNull();
  });

  it('answers findByCriteria with a page of the matching views', async () => {
    const repository = create();
    for (const [id, value] of [
      ['a', 3],
      ['b', 1],
      ['c', 2],
    ] as const) {
      repository.put({ id, value });
    }

    const result = await repository.findByCriteria(
      new Criteria()
        .addFilter({ field: 'value', operator: 'gt', value: 1 })
        .addSort({ field: 'value', direction: 'asc' })
        .paginate({ page: 1, pageSize: 1 }),
    );

    expect(result.items).toEqual([{ id: 'c', value: 2 }]);
    expect(result.total).toBe(2);
  });

  it('copies views on the way in and out, so changing one never changes the stored view', async () => {
    interface IOrderView {
      id: string;
      placedAt: Date;
      lines: { sku: string }[];
    }
    const repository = new InMemoryReadRepository<string, IOrderView>({ idOf: (view) => view.id });
    const change = (view: IOrderView | null | undefined) => {
      view?.placedAt.setTime(0);
      view?.lines.push({ sku: 'extra' });
      Object.assign(view?.lines[0] ?? {}, { sku: 'changed' });
    };
    const original = (): IOrderView => ({ id: 'a', placedAt: new Date('2026-01-01'), lines: [{ sku: 'book' }] });
    const view = original();

    repository.put(view);
    change(view);
    await expect(repository.findById('a')).resolves.toEqual(original());

    change(await repository.findById('a'));
    change((await repository.findByCriteria(new Criteria())).items[0]);
    await expect(repository.findById('a')).resolves.toEqual(original());
  });

  it('keeps a view that is a class instance as it is', async () => {
    class CounterView {
      constructor(
        readonly id: string,
        readonly value: number,
      ) {}
    }
    const repository = new InMemoryReadRepository<string, CounterView>({ idOf: (view) => view.id });
    const view = new CounterView('a', 1);
    repository.put(view);

    await expect(repository.findById('a')).resolves.toBe(view);
  });

  it('keys value-object ids by their primitives', async () => {
    const repository = new InMemoryReadRepository<UuidValueObject, ICounterView>({
      idOf: (view) => new UuidValueObject(view.id),
    });
    repository.put({ id: ID_A, value: 1 });

    await expect(repository.findById(new UuidValueObject(ID_A))).resolves.toEqual({ id: ID_A, value: 1 });
  });
});
