import type { DomainEvent } from '../events/domain-event.js';
import type { ValueObject } from '../value-objects/value-object.js';

/**
 * Base for every aggregate. Keeps its own event buffer and the version used as its
 * concurrency token. A new aggregate starts at version 0; a reconstituted one receives the
 * stored version. How and when it is stored is the write repository's concern, which calls
 * `clearDomainEvents()` only once the events are safely stored.
 */
export abstract class AggregateRoot<TId extends ValueObject<unknown, unknown>> {
  private events: DomainEvent[] = [];

  constructor(
    readonly id: TId,
    readonly version = 0,
  ) {}

  protected record(event: DomainEvent): void {
    this.events.push(event);
  }

  /** Reads the buffer without draining it. */
  peekDomainEvents(): readonly DomainEvent[] {
    return [...this.events];
  }

  clearDomainEvents(): void {
    this.events = [];
  }

  /** Same class and equal id. Null-safe. */
  equals(other: AggregateRoot<TId> | null | undefined): boolean {
    if (other === null || other === undefined) return false;
    if (other.constructor !== this.constructor) return false;
    return this.id.equals(other.id);
  }
}
