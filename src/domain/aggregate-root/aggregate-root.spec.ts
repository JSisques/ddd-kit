import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DomainEvent } from '../events/domain-event.js';
import { UuidValueObject } from '../value-objects/uuid/uuid.value-object.js';
import { ValueObject, type ValueObjectPrimitives } from '../value-objects/value-object.js';
import { AggregateRoot } from './aggregate-root.js';

const ID_A = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
const ID_B = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c';
const NOW = new Date('2026-01-01T00:00:00Z');
const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

class SampleChanged extends DomainEvent<{ title: string }> {
  static readonly EVENT_NAME = 'SAMPLE_CHANGED';
}

class SampleArchived extends DomainEvent<undefined> {
  static readonly EVENT_NAME = 'SAMPLE_ARCHIVED';
}

class SampleAggregate extends AggregateRoot<ValueObject<unknown, unknown>> {
  change(title: string): void {
    this.record(SampleChanged, { title });
  }

  archive(): void {
    this.record(SampleArchived);
  }

  /** Never called: only the compiler reads it. */
  doesNotCompile(): void {
    // @ts-expect-error the data of another event
    this.record(SampleChanged, { total: 3 });
    // @ts-expect-error an event with data needs it
    this.record(SampleChanged);
    // @ts-expect-error an event without data takes none
    this.record(SampleArchived, { title: 'a' });
  }
}

class PlainId extends ValueObject<ValueObjectPrimitives> {
  protected validate(): void {}

  toPrimitives(): ValueObjectPrimitives {
    return this._value;
  }
}

const titles = (aggregate: SampleAggregate): string[] =>
  aggregate.peekDomainEvents().map((event) => (event as SampleChanged).data.title);

describe('AggregateRoot', () => {
  it('starts at version 0 when created', () => {
    const aggregate = new SampleAggregate(new UuidValueObject(ID_A));

    expect(aggregate.version).toBe(0);
  });

  it('keeps the version it is reconstituted with', () => {
    const aggregate = new SampleAggregate(new UuidValueObject(ID_A), 3);

    expect(aggregate.version).toBe(3);
  });

  it('takes a stored version only through the static restoreVersion', () => {
    const aggregate = new SampleAggregate(new UuidValueObject(ID_A));

    AggregateRoot.restoreVersion(aggregate, 3);

    expect(aggregate.version).toBe(3);
    expect('restoreVersion' in aggregate).toBe(false);
  });

  it('exposes no persistence state', () => {
    const aggregate = new SampleAggregate(new UuidValueObject(ID_A), 3);

    expect('isNew' in aggregate).toBe(false);
    expect('markPersisted' in aggregate).toBe(false);
    expect('persisted' in aggregate).toBe(false);
  });

  it('does not drain the buffer when peeking twice', () => {
    const aggregate = new SampleAggregate(new UuidValueObject(ID_A));
    aggregate.change('a');

    expect(titles(aggregate)).toEqual(['a']);
    expect(titles(aggregate)).toEqual(['a']);
  });

  it('does not let callers mutate the buffer through the peeked array', () => {
    const aggregate = new SampleAggregate(new UuidValueObject(ID_A));
    aggregate.change('a');

    (aggregate.peekDomainEvents() as DomainEvent[]).pop();

    expect(aggregate.peekDomainEvents()).toHaveLength(1);
  });

  it('keeps events in recording order', () => {
    const aggregate = new SampleAggregate(new UuidValueObject(ID_A));
    aggregate.change('a');
    aggregate.change('b');

    expect(titles(aggregate)).toEqual(['a', 'b']);
  });

  it('empties the buffer on clearDomainEvents', () => {
    const aggregate = new SampleAggregate(new UuidValueObject(ID_A));
    aggregate.change('a');

    aggregate.clearDomainEvents();

    expect(aggregate.peekDomainEvents()).toEqual([]);
  });

  it('removes only the oldest events when clearDomainEvents receives a count', () => {
    const aggregate = new SampleAggregate(new UuidValueObject(ID_A));
    aggregate.change('a');
    aggregate.change('b');

    aggregate.clearDomainEvents(1);

    expect(titles(aggregate)).toEqual(['b']);
  });

  it('exposes its id', () => {
    const id = new UuidValueObject(ID_A);

    expect(new SampleAggregate(id).id).toBe(id);
  });

  it('is equal to another aggregate of the same class and id', () => {
    const aggregate = new SampleAggregate(new UuidValueObject(ID_A));

    expect(aggregate.equals(new SampleAggregate(new UuidValueObject(ID_A)))).toBe(true);
    expect(aggregate.equals(new SampleAggregate(new UuidValueObject(ID_B)))).toBe(false);
    expect(aggregate.equals(null)).toBe(false);
    expect(aggregate.equals(undefined)).toBe(false);
  });

  it('is not equal to an aggregate of another class with the same id', () => {
    class OtherAggregate extends AggregateRoot<UuidValueObject> {}

    expect(new SampleAggregate(new UuidValueObject(ID_A)).equals(new OtherAggregate(new UuidValueObject(ID_A)))).toBe(
      false,
    );
  });
});

describe('AggregateRoot.record', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('builds the event from its class and its data, and fills in the envelope', () => {
    const aggregate = new SampleAggregate(new UuidValueObject(ID_A), 3);

    aggregate.change('a');

    const [event] = aggregate.peekDomainEvents();
    expect(event).toBeInstanceOf(SampleChanged);
    expect({ ...event }).toEqual({
      eventId: expect.stringMatching(UUID_V7),
      schemaVersion: 1,
      correlationId: expect.stringMatching(UUID_V7),
      causationId: null,
      aggregateId: ID_A,
      aggregateType: 'SampleAggregate',
      aggregateVersion: 4,
      occurredAt: NOW,
      data: { title: 'a' },
    });
    expect(aggregate.version).toBe(3);
  });

  it('gives the events recorded before one save the same version, the one the save stores', () => {
    const aggregate = new SampleAggregate(new UuidValueObject(ID_A));

    aggregate.change('a');
    aggregate.change('b');

    expect(aggregate.peekDomainEvents().map((event) => event.aggregateVersion)).toEqual([1, 1]);
  });

  it('records an event without data from its class alone', () => {
    const aggregate = new SampleAggregate(new UuidValueObject(ID_A));

    aggregate.archive();

    const [event] = aggregate.peekDomainEvents();
    expect(event).toBeInstanceOf(SampleArchived);
    expect(event?.data).toBeUndefined();
  });

  it.each<[string, ValueObjectPrimitives, string]>([
    ['a string', 'order-1', 'order-1'],
    ['a number', 7, '7'],
    ['several values', { tenant: 't1', number: { b: 1, a: 7 } }, '{"number":{"a":7,"b":1},"tenant":"t1"}'],
    ['the same values in another order', { number: { a: 7, b: 1 }, tenant: 't1' }, '{"number":{"a":7,"b":1},"tenant":"t1"}'],
    ['a list', ['b', 'a'], '["b","a"]'],
  ])('writes an id with %s as text', (_case, id, expected) => {
    const aggregate = new SampleAggregate(new PlainId(id));

    aggregate.archive();

    expect(aggregate.peekDomainEvents()[0]?.aggregateId).toBe(expected);
  });
});
