import { describe, expect, it, vi } from 'vitest';

import { AggregateRoot } from './aggregate-root.js';
import { EventSourcedAggregateRoot } from './event-sourced-aggregate-root.js';
import { DomainEvent, generateEventMetadata } from '../events/domain-event.js';
import { UuidValueObject } from '../value-objects/uuid/uuid.value-object.js';

const ID_A = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
const OCCURRED_AT = new Date('2026-01-01T00:00:00Z');

class CountedEvent extends DomainEvent<{ step: number }> {
  static readonly EVENT_NAME = 'COUNTED_EVENT';
}

/** An event as a store gives it back. */
function stored(step: number, aggregateVersion: number): CountedEvent {
  return new CountedEvent(
    generateEventMetadata({
      occurredAt: OCCURRED_AT,
      aggregateId: ID_A,
      aggregateType: 'CounterAggregate',
      aggregateVersion,
    }),
    { step },
  );
}

/** Test double: a counter whose only state change is `handleChange`, one event per step. */
class CounterAggregate extends EventSourcedAggregateRoot<UuidValueObject> {
  count = 0;

  change(step: number): void {
    this.apply(CountedEvent, { step });
  }

  /** Never called: only the compiler reads it. */
  doesNotCompile(): void {
    // @ts-expect-error the data of another event
    this.apply(CountedEvent, { total: 3 });
  }

  protected handleChange(event: DomainEvent): void {
    if (!(event instanceof CountedEvent)) {
      throw new Error(`Unexpected event ${event.eventId}`);
    }
    if (event.data.step < 0) {
      throw new Error(`Negative step ${event.data.step}`);
    }
    this.count += event.data.step;
  }
}

const recorded = (aggregate: CounterAggregate): [number, number][] =>
  aggregate.peekDomainEvents().map((event) => [(event as CountedEvent).data.step, event.aggregateVersion]);

function newCounter(): CounterAggregate {
  return new CounterAggregate(new UuidValueObject(ID_A));
}

describe('EventSourcedAggregateRoot', () => {
  it('is an AggregateRoot (S1)', () => {
    const aggregate = newCounter();

    expect(aggregate).toBeInstanceOf(EventSourcedAggregateRoot);
    expect(aggregate).toBeInstanceOf(AggregateRoot);
    expect(aggregate.version).toBe(0);
    expect(aggregate.peekDomainEvents()).toEqual([]);
  });

  it('apply changes the state, records the event and bumps the version (S2)', () => {
    const aggregate = newCounter();

    aggregate.change(3);
    aggregate.change(4);

    expect(aggregate.count).toBe(7);
    expect(aggregate.version).toBe(2);
    expect(recorded(aggregate)).toEqual([
      [3, 1],
      [4, 2],
    ]);
  });

  it('apply fills in the envelope, and handleChange receives the event that is recorded', () => {
    vi.useFakeTimers({ now: OCCURRED_AT });
    const handled: DomainEvent[] = [];
    class WatchedCounter extends CounterAggregate {
      protected override handleChange(event: DomainEvent): void {
        handled.push(event);
      }
    }
    const aggregate = new WatchedCounter(new UuidValueObject(ID_A));

    aggregate.change(3);
    vi.useRealTimers();

    const [event] = aggregate.peekDomainEvents();
    expect(event).toBeInstanceOf(CountedEvent);
    expect(event).toMatchObject({
      aggregateId: ID_A,
      aggregateType: 'WatchedCounter',
      aggregateVersion: 1,
      occurredAt: OCCURRED_AT,
    });
    expect(handled).toHaveLength(1);
    expect(handled[0]).toBe(event);
  });

  it('apply leaves nothing recorded and the version untouched when handleChange throws (S2)', () => {
    const aggregate = newCounter();

    expect(() => aggregate.change(-1)).toThrow('Negative step -1');

    expect(aggregate.count).toBe(0);
    expect(aggregate.version).toBe(0);
    expect(aggregate.peekDomainEvents()).toEqual([]);
  });

  it('apply keeps the earlier successful events when a later handleChange throws (S2)', () => {
    const aggregate = newCounter();

    aggregate.change(2);
    expect(() => aggregate.change(-5)).toThrow('Negative step -5');

    expect(aggregate.count).toBe(2);
    expect(aggregate.version).toBe(1);
    expect(recorded(aggregate)).toEqual([[2, 1]]);
  });

  it('apply continues from the version of the history', () => {
    const aggregate = newCounter();
    aggregate.rehydrate([stored(2, 1), stored(3, 2)]);

    aggregate.change(4);

    expect(recorded(aggregate)).toEqual([[4, 3]]);
  });

  it('hides apply from application code', () => {
    const aggregate = newCounter();

    // @ts-expect-error apply is protected: application code goes through the business methods
    aggregate.apply(CountedEvent, { step: 1 });

    expect(aggregate.count).toBe(1);
  });

  it('rehydrate replays the history to rebuild the state and the version, recording nothing (S3)', () => {
    const aggregate = newCounter();
    const history = [stored(2, 1), stored(3, 2), stored(5, 3)];

    aggregate.rehydrate(history);

    expect(aggregate.count).toBe(10);
    expect(aggregate.version).toBe(3);
    expect(aggregate.peekDomainEvents()).toEqual([]);
  });

  it('rehydrate sets the version to the last event aggregateVersion even when it is not the count (S3)', () => {
    const aggregate = newCounter();

    aggregate.rehydrate([stored(7, 9)]);

    expect(aggregate.count).toBe(7);
    expect(aggregate.version).toBe(9);
    expect(aggregate.peekDomainEvents()).toEqual([]);
  });

  it('rehydrate leaves the version at 0 and records nothing for an empty history (S3)', () => {
    const aggregate = newCounter();

    aggregate.rehydrate([]);

    expect(aggregate.count).toBe(0);
    expect(aggregate.version).toBe(0);
    expect(aggregate.peekDomainEvents()).toEqual([]);
  });
});
