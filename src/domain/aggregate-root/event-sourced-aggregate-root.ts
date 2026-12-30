import { AggregateRoot } from './aggregate-root.js';
import type { DomainEvent, DomainEventClass, DomainEventDataArgs } from '../events/domain-event.js';
import type { ValueObject } from '../value-objects/value-object.js';

/**
 * Base for event-sourced aggregates ([ADR-0015](../../../../docs/decisions/0015-persistence-unit-of-work-event-store-and-snapshots.md)).
 * Extends `AggregateRoot` and owns the two operations that rebuild or advance the aggregate from
 * its events: `apply` changes the state and records the event together, and `rehydrate` replays a
 * stored history to rebuild the state and the version without recording anything. Subclasses only
 * implement `handleChange`, the business rule for one event; recording and versioning belong to
 * this base and are never repeated below it.
 */
export abstract class EventSourcedAggregateRoot<TId extends ValueObject<unknown, unknown>> extends AggregateRoot<TId> {
  /** The business rule that changes the state for one event. */
  protected abstract handleChange(event: DomainEvent): void;

  /**
   * Builds the event from its class and its data, with the envelope `record` fills in, and changes the
   * state and records it together: `handleChange` runs first, so if it throws nothing is recorded and the
   * version is untouched. Then the version advances to the one the event carries. Protected, so
   * application code changes the aggregate only through its business methods.
   */
  protected apply<TData>(event: DomainEventClass<TData>, ...data: DomainEventDataArgs<TData>): void {
    const nextVersion = this.version + 1;
    this.recordAfter((recorded) => this.handleChange(recorded), event, ...data);
    this.setVersion(nextVersion);
  }

  /**
   * Replays a stored history to rebuild the state: `handleChange` runs for each event in order,
   * nothing is recorded, and the version becomes the last event's `metadata.aggregateVersion`
   * (an empty history leaves the version at 0).
   */
  rehydrate(events: readonly DomainEvent[]): void {
    for (const event of events) {
      this.handleChange(event);
    }
    const last = events.at(-1);
    if (last !== undefined) {
      this.setVersion(last.aggregateVersion);
    }
  }
}