import { generateUuidV7 } from '../../domain/value-objects/uuid/generate-uuid-v7.js';
import type { IHandledMessage } from '../execution-context/execution-context.js';
import { inheritedExecutionContext } from '../execution-context/execution-context-store.js';
import { DEFAULT_INTEGRATION_EVENT_VERSION } from './default-integration-event-version.constants.js';

/**
 * Public, versioned contract that crosses bounded contexts ([ADR-0016](../../../docs/decisions/0016-integration-events-travel-through-an-outbox-and-an-inbox.md)):
 * only integration events leave the context, so a domain model can change without breaking
 * consumers as long as the translator keeps this contract. It is distinct from `DomainEvent` and
 * never subclasses it: consumers see this, not the domain's envelope. The time comes from the
 * caller (an `IClock` in the application layer), as in the domain event convention.
 */
// The ADR names the contract `IntegrationEvent` (no `I` prefix); renaming it would diverge the
// public API from ADR-0016, so the interface-prefix convention is waived here, as elsewhere the
// kit waives shared-config rules that do not fit its design.
// eslint-disable-next-line @typescript-eslint/naming-convention
export interface IntegrationEvent<TPayload = unknown> {
  /** UUID v7 that identifies this integration event; the inbox deduplicates on it. */
  readonly eventId: string;
  /** Stable name used to serialize and route the event, like `EVENT_NAME` on domain events. */
  readonly name: string;
  /** Version of this integration contract: consumers read it to evolve the shape without breaking. */
  readonly version: number;
  readonly occurredAt: Date;
  /** Groups every message and event of one business operation, on both sides of the boundary. */
  readonly correlationId: string;
  /** Id of the message that caused this event, or null when it has no cause. */
  readonly causationId: string | null;
  /** Id of the tenant the operation ran for, or null when it was not scoped to one. */
  readonly tenantId: string | null;
  /** Event's own data, shaped by the contract. */
  readonly payload: TPayload;
}

/** Inputs for `generateIntegrationEvent`: the caller supplies the name, the time and the payload. */
export interface IIntegrationEventInput<TPayload = unknown> {
  name: string;
  occurredAt: Date;
  payload: TPayload;
  eventId?: string;
  version?: number;
  /** Defaults to the correlation of the message being handled, or to a new UUID v7 without one. */
  correlationId?: string;
  /** Defaults to the id of the message being handled, or to null without one. */
  causationId?: string | null;
  /** Defaults to the tenant of the message being handled, or to null without one. */
  tenantId?: string | null;
}

// Any RFC 9562 version, same shape the domain's UuidValueObject validates, without pinning the version:
// the factory default is UUID v7, but callers may bring any well-formed id.
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Builds a fresh integration event, following the domain event envelope conventions: the event id defaults to a UUID v7 and the version to 1.
 * `occurredAt` is defensively copied, so later caller mutation cannot change the event. The payload is kept by reference:
 * the caller retains ownership of the payload object and must not mutate it once the event is published.
 * Throws a `TypeError` on invalid input: a missing, non-string or blank `name`; a `version` that is not a positive integer;
 * a missing or invalid `occurredAt` Date; an explicit `eventId` that is not a well-formed UUID; or a blank `correlationId`.
 * The correlation, causation and tenant come from the message being handled unless the input gives them. The user
 * stays out of the contract: another context must not act with an identity it did not authenticate.
 */
export function generateIntegrationEvent<TPayload>(input: IIntegrationEventInput<TPayload>): IntegrationEvent<TPayload> {
  if (typeof input.name !== 'string' || input.name.trim() === '') {
    throw new TypeError('generateIntegrationEvent: name must be a non-empty string');
  }
  if (input.version !== undefined && (!Number.isInteger(input.version) || input.version < 1)) {
    throw new TypeError('generateIntegrationEvent: version must be a positive integer');
  }
  if (!(input.occurredAt instanceof Date) || Number.isNaN(input.occurredAt.getTime())) {
    throw new TypeError('generateIntegrationEvent: occurredAt must be a valid Date');
  }
  // An explicitly empty eventId means "no id supplied": generate one instead of keeping the empty string.
  const providedEventId = input.eventId === undefined || input.eventId === '' ? undefined : input.eventId;
  const eventId = providedEventId ?? generateUuidV7();
  if (typeof eventId !== 'string' || !UUID_PATTERN.test(eventId)) {
    throw new TypeError('generateIntegrationEvent: eventId must be a well-formed UUID');
  }
  const inherited = inheritedExecutionContext();
  const correlationId = input.correlationId ?? inherited?.correlationId ?? generateUuidV7();
  if (typeof correlationId !== 'string' || correlationId.trim() === '') {
    throw new TypeError('generateIntegrationEvent: correlationId must be a non-empty string');
  }
  return {
    eventId,
    name: input.name,
    version: input.version ?? DEFAULT_INTEGRATION_EVENT_VERSION,
    occurredAt: new Date(input.occurredAt.getTime()),
    correlationId,
    causationId: input.causationId === undefined ? (inherited?.causationId ?? null) : input.causationId,
    tenantId: input.tenantId === undefined ? (inherited?.tenantId ?? null) : input.tenantId,
    payload: input.payload,
  };
}

/**
 * The handled message a consumer runs its handler with, through `runWithMessage`: it restores the
 * context of the operation that produced the event, so what the handler dispatches is caused by the
 * event. There is no user. The tenant is the one the producer wrote: consume only from trusted sources.
 */
export function integrationEventToHandledMessage(event: IntegrationEvent): IHandledMessage {
  return {
    context: {
      correlationId: event.correlationId,
      causationId: event.causationId,
      userId: null,
      tenantId: event.tenantId,
    },
    messageId: event.eventId,
  };
}