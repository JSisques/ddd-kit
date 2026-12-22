import { describe, expect, it } from 'vitest';

import type { IProjection } from '../../application/projections/projection.js';
import { VersionConflictException } from '../../domain/repositories/version-conflict.exception.js';
import { DomainEvent, generateEventMetadata } from '../../domain/events/domain-event.js';
import type { IStoredEvent } from '../../domain/events/event-store.js';
import { InMemoryEventStore } from './in-memory-event-store.js';

class TestEvent extends DomainEvent {
  static readonly EVENT_NAME = 'test-event';

  readonly value: number;

  constructor(metadata: Parameters<typeof generateEventMetadata>[0], value: number) {
    super(generateEventMetadata(metadata));
    this.value = value;
  }
}

const STREAM = 'orders-1';

function event(streamVersion: number, value: number): TestEvent {
  return new TestEvent(
    {
      occurredAt: new Date('2026-12-14T00:00:00.000Z'),
      aggregateId: STREAM,
      aggregateType: 'TestAggregate',
      aggregateVersion: streamVersion,
    },
    value,
  );
}

/** Records the value of every event it is given, so an event applied twice shows up twice. */
class RecordingProjection implements IProjection {
  readonly applied: number[] = [];
  checkpoint = 0;

  async project(events: readonly IStoredEvent[]): Promise<void> {
    for (const { event, position } of events) {
      this.applied.push((event as TestEvent).value);
      this.checkpoint = position;
    }
  }

  async rebuild(): Promise<void> {
    this.applied.length = 0;
    this.checkpoint = 0;
  }
}

function values(events: readonly DomainEvent[]): number[] {
  return events.map((stored) => (stored as TestEvent).value);
}

describe('InMemoryEventStore', () => {
  it('appends the first batch to an empty stream at expected version 0, stored in order at consecutive positions', async () => {
    const store = new InMemoryEventStore();

    await store.append(STREAM, [event(1, 1), event(2, 2)], 0);

    expect(values(await store.read(STREAM, 0))).toEqual([1, 2]);
    expect((await store.readAll(0)).map((stored) => stored.position)).toEqual([1, 2]);
  });

  it('throws VersionConflictException when expectedVersion does not match the stored version, and the rejected append leaves the stream unchanged', async () => {
    const store = new InMemoryEventStore();
    await store.append(STREAM, [event(1, 1)], 0);

    let thrown: unknown;
    try {
      await store.append(STREAM, [event(2, 2)], 0);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(VersionConflictException);
    expect(thrown).toMatchObject({
      code: VersionConflictException.CODE,
      message: 'Version conflict on orders-1: stored version is 1, the caller has 0',
      storedVersion: 1,
      attemptedVersion: 0,
    });
    expect(values(await store.read(STREAM, 0))).toEqual([1]);
    expect(await store.readAll(0)).toHaveLength(1);
  });

  it('appends the next batch when expectedVersion matches the stored version, stored after the previous ones', async () => {
    const store = new InMemoryEventStore();
    await store.append(STREAM, [event(1, 1)], 0);

    await store.append(STREAM, [event(2, 2), event(3, 3)], 1);

    expect(values(await store.read(STREAM, 0))).toEqual([1, 2, 3]);
    expect((await store.readAll(0)).map((stored) => stored.position)).toEqual([1, 2, 3]);
  });

  it.each([
    { name: 'repeats the current version', versions: [1], wanted: 2, got: 1 },
    { name: 'skips a version', versions: [3], wanted: 2, got: 3 },
    { name: 'is NaN', versions: [Number.NaN], wanted: 2, got: Number.NaN },
    { name: 'breaks the sequence inside the batch', versions: [2, 2], wanted: 3, got: 2 },
  ])('rejects the whole batch when an event version $name, and the stream still accepts the right one', async ({ versions, wanted, got }) => {
    const store = new InMemoryEventStore();
    await store.append(STREAM, [event(1, 1)], 0);

    await expect(store.append(STREAM, versions.map((version) => event(version, 9)), 1)).rejects.toThrow(
      new RangeError(`Event aggregateVersion in stream ${STREAM} must be ${wanted}, got ${got}`),
    );

    expect(values(await store.read(STREAM, 0))).toEqual([1]);
    expect(await store.readAll(0)).toHaveLength(1);

    await store.append(STREAM, [event(2, 2)], 1);
    expect((await store.readAll(0)).map((stored) => stored.position)).toEqual([1, 2]);
  });

  it('reads only the events at or after fromVersion, in stream order', async () => {
    const store = new InMemoryEventStore();
    await store.append(STREAM, [event(1, 1), event(2, 2), event(3, 3)], 0);

    expect(values(await store.read(STREAM, 2))).toEqual([2, 3]);
    expect(values(await store.read(STREAM, 3))).toEqual([3]);
    expect(values(await store.read(STREAM, 4))).toEqual([]);
  });

  it('reads an unknown stream as empty', async () => {
    const store = new InMemoryEventStore();

    expect(await store.read('unknown', 0)).toEqual([]);
  });

  it('readAll returns the events of every stream in one global order, interleaved by append batch', async () => {
    const store = new InMemoryEventStore();
    await store.append('orders-1', [event(1, 1)], 0);
    await store.append('orders-2', [event(1, 2)], 0);
    await store.append('orders-1', [event(2, 3)], 1);

    const all = await store.readAll(0);
    expect(all.map((stored) => (stored.event as TestEvent).value)).toEqual([1, 2, 3]);
    expect(all.map((stored) => stored.position)).toEqual([1, 2, 3]);
  });

  it('readAll returns frozen records, so a reader cannot change the global order', async () => {
    const store = new InMemoryEventStore();
    await store.append(STREAM, [event(1, 1)], 0);
    const [record] = await store.readAll(0);

    expect(() => Object.assign(record as IStoredEvent, { position: 99 })).toThrow(TypeError);

    expect((await store.readAll(0)).map((stored) => stored.position)).toEqual([1]);
  });

  it('readAll returns only the stored events after afterPosition, excluding the event at that position', async () => {
    const store = new InMemoryEventStore();
    await store.append('orders-1', [event(1, 1)], 0);
    await store.append('orders-2', [event(1, 2)], 0);
    await store.append('orders-1', [event(2, 3)], 1);

    const after = await store.readAll(1);
    expect(after.map((stored) => (stored.event as TestEvent).value)).toEqual([2, 3]);
    expect(after.map((stored) => stored.position)).toEqual([2, 3]);
    expect(await store.readAll(3)).toEqual([]);
  });

  it('applies each event once to a projection that polls readAll from its checkpoint, and every event again after a rebuild', async () => {
    const store = new InMemoryEventStore();
    const projection = new RecordingProjection();
    const poll = async () => projection.project(await store.readAll(projection.checkpoint));
    await store.append('orders-1', [event(1, 1), event(2, 2)], 0);

    await poll();
    await poll();
    await poll();

    expect(projection.applied).toEqual([1, 2]);
    expect(projection.checkpoint).toBe(2);

    await store.append('orders-2', [event(1, 3)], 0);
    await poll();

    expect(projection.applied).toEqual([1, 2, 3]);
    expect(projection.checkpoint).toBe(3);

    await projection.rebuild();
    await poll();

    expect(projection.applied).toEqual([1, 2, 3]);
  });
});