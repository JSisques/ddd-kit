import { generateUuidV7 } from '../value-objects/uuid/generate-uuid-v7.js';
import { DEFAULT_EVENT_SCHEMA_VERSION } from './default-event-schema-version.constants.js';

/** Envelope fields carried by every domain event. */
export interface IEventMetadata {
  /** UUID v7 that identifies this event. */
  eventId: string;
  schemaVersion: number;
  /** Groups every event produced by one business operation. */
  correlationId: string;
  /** Id of the message that caused this event, or null when it has no cause. */
  causationId: string | null;
  /** Id of the aggregate that produced this event. */
  aggregateId: string;
  /** Name of the aggregate class that produced this event. */
  aggregateType: string;
  /** Version of the aggregate after the event: a new event carries `version + 1`. */
  aggregateVersion: number;
  occurredAt: Date;
}

/** Inputs for `generateEventMetadata`: the caller supplies the time and the aggregate identity. */
export interface IEventMetadataInput {
  occurredAt: Date;
  aggregateId: string;
  aggregateType: string;
  /** Version of the aggregate after the event: a new event carries `version + 1`. */
  aggregateVersion: number;
  eventId?: string;
  schemaVersion?: number;
  correlationId?: string;
  causationId?: string | null;
}

/**
 * Builds a fresh envelope. `AggregateRoot.record` calls it for the events of an aggregate; call it yourself
 * only for an event built outside one, such as in the test of an event handler.
 */
export function generateEventMetadata(input: IEventMetadataInput): IEventMetadata {
  return {
    eventId: input.eventId ?? generateUuidV7(),
    schemaVersion: input.schemaVersion ?? DEFAULT_EVENT_SCHEMA_VERSION,
    correlationId: input.correlationId ?? generateUuidV7(),
    causationId: input.causationId ?? null,
    aggregateId: input.aggregateId,
    aggregateType: input.aggregateType,
    aggregateVersion: input.aggregateVersion,
    occurredAt: input.occurredAt,
  };
}

/**
 * Base for every domain event: the envelope plus `data`, the event's own payload. An event without data
 * extends `DomainEvent<undefined>`. An aggregate builds its events through `record` or `apply`; an event
 * store builds a stored one again with this constructor and the original envelope. Each subclass declares its name once as `static readonly EVENT_NAME`, the stable name used to
 * serialize and route the event instead of the class name, which a minifier can change. The set
 * of names stays open: every bounded context adds its own events.
 */
export abstract class DomainEvent<TData = unknown> implements IEventMetadata {
  readonly eventId: string;
  readonly schemaVersion: number;
  readonly correlationId: string;
  readonly causationId: string | null;
  readonly aggregateId: string;
  readonly aggregateType: string;
  readonly aggregateVersion: number;
  readonly occurredAt: Date;

  /** Keeps its own copy of `occurredAt`, and throws `TypeError` when it is not a valid `Date`. */
  constructor(
    metadata: IEventMetadata,
    readonly data: TData,
  ) {
    if (!(metadata.occurredAt instanceof Date) || Number.isNaN(metadata.occurredAt.getTime())) {
      throw new TypeError('DomainEvent: occurredAt must be a valid Date');
    }
    this.eventId = metadata.eventId;
    this.schemaVersion = metadata.schemaVersion;
    this.correlationId = metadata.correlationId;
    this.causationId = metadata.causationId;
    this.aggregateId = metadata.aggregateId;
    this.aggregateType = metadata.aggregateType;
    this.aggregateVersion = metadata.aggregateVersion;
    this.occurredAt = new Date(metadata.occurredAt.getTime());
  }
}

/** A concrete event class that keeps the constructor of `DomainEvent`, so an aggregate can build its events. */
export type DomainEventClass<TData> = new (metadata: IEventMetadata, data: TData) => DomainEvent<TData>;

/** The data `record` and `apply` take after the event class: required unless `TData` includes `undefined`. */
export type DomainEventDataArgs<TData> = undefined extends TData
  ? [data?: NoInfer<TData>]
  : [data: NoInfer<TData>];
