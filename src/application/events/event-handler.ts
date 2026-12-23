import type { DomainEvent } from '../../domain/events/domain-event.js';

/** Reacts to one domain event type. An event type can have any number of handlers, or none. */
export interface IEventHandler<TEvent extends DomainEvent> {
  /** Declared as a property, not a method, so TypeScript refuses a handler that needs a subclass of `TEvent`. */
  readonly handle: (event: TEvent) => Promise<void>;
}
