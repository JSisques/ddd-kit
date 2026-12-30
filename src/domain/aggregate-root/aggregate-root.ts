import { Entity } from '../entity/entity.js';
import {
  type DomainEvent,
  type DomainEventClass,
  type DomainEventDataArgs,
  generateEventMetadata,
} from '../events/domain-event.js';
import { sortKeys } from '../value-objects/sort-keys.js';
import type { ValueObject } from '../value-objects/value-object.js';

/**
 * The id as the text an event carries: the plain value of a simple id, or JSON with sorted keys for an id
 * with several values. It is stored with the events, so its format must not change.
 */
function aggregateIdOf(id: ValueObject<unknown, unknown>): string {
  const primitives = id.toPrimitives();
  return typeof primitives === 'object' ? JSON.stringify(primitives, sortKeys) : String(primitives);
}

/**
 * Base for every aggregate. Extends `Entity` (identity, null-safe equality by id) and keeps
 * its own event buffer and the version used as its concurrency token. A new aggregate starts
 * at version 0; a reconstituted one receives the stored version. How and when it is stored is
 * the write repository's concern, which calls `clearDomainEvents()` only once the events are
 * safely stored.
 */
export abstract class AggregateRoot<TId extends ValueObject<unknown, unknown>> extends Entity<TId> {
  private events: DomainEvent[] = [];

  constructor(id: TId, readonly version = 0) {
    super(id);
  }

  /**
   * Sets the version. Additive surface for the event-sourced hierarchy, which advances the version
   * when it records an event and rebuilds it when it rehydrates a history. Repositories go through
   * `AggregateRoot.restoreVersion`.
   */
  protected setVersion(version: number): void {
    // `version` is a readonly constructor property; this protected member is the one sanctioned
    // place that changes it, for apply, rehydrate and restoreVersion.
    (this as { version: number }).version = version;
  }

  /**
   * Tells an aggregate the version the store has for it. Only repositories call it: after storing a
   * state-stored aggregate, so the same instance can be saved again, and after restoring a snapshot,
   * before the later events are replayed. It is static so that an aggregate offers its application
   * code no way to change the version.
   */
  static restoreVersion(aggregate: AggregateRoot<ValueObject<unknown, unknown>>, version: number): void {
    aggregate.setVersion(version);
  }

  /**
   * Records an event from its class and its data, and fills in the envelope: the id, the class name and the
   * next version of this aggregate, and the current time
   * ([ADR-0038](../../../../docs/decisions/0038-the-aggregate-fills-in-the-envelope-of-its-events.md)).
   * An event without data is recorded with its class alone.
   */
  protected record<TData>(event: DomainEventClass<TData>, ...data: DomainEventDataArgs<TData>): void {
    this.recordAfter(() => undefined, event, ...data);
  }

  /**
   * Builds the event, runs `change` with it and then records it, so nothing is recorded when `change`
   * throws. Additive surface for the event-sourced hierarchy, whose `apply` changes the state with the
   * event it records. Aggregates call `record` or `apply`.
   */
  protected recordAfter<TData>(
    change: (event: DomainEvent) => void,
    event: DomainEventClass<TData>,
    ...[data]: DomainEventDataArgs<TData>
  ): void {
    const metadata = generateEventMetadata({
      aggregateId: aggregateIdOf(this.id),
      aggregateType: this.constructor.name,
      aggregateVersion: this.version + 1,
      // eslint-disable-next-line no-restricted-syntax -- the only place where the domain reads the clock (ADR-0038)
      occurredAt: new Date(),
    });
    // `data` is missing only when `TData` includes `undefined`.
    const recorded = new event(metadata, data as TData);
    change(recorded);
    this.events.push(recorded);
  }

  /** Reads the buffer without draining it. */
  peekDomainEvents(): readonly DomainEvent[] {
    return [...this.events];
  }

  /**
   * Empties the buffer, or removes only its `count` oldest events. A repository that stores the events
   * asynchronously passes how many it stored, so an event recorded in the meantime stays.
   */
  clearDomainEvents(count = this.events.length): void {
    this.events = this.events.slice(count);
  }
}
