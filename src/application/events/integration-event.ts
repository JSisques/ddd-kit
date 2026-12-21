import { generateUuidV7 } from '../../domain/value-objects/uuid/generate-uuid-v7.js';

/** Default version of an integration event contract. */
export const DEFAULT_INTEGRATION_EVENT_VERSION = 1;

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
}

/** Builds a fresh integration event, following the domain event envelope conventions: the event id defaults to a UUID v7 and the version to 1. */
export function generateIntegrationEvent<TPayload>(input: IIntegrationEventInput<TPayload>): IntegrationEvent<TPayload> {
  return {
    eventId: input.eventId ?? generateUuidV7(),
    name: input.name,
    version: input.version ?? DEFAULT_INTEGRATION_EVENT_VERSION,
    occurredAt: input.occurredAt,
    payload: input.payload,
  };
}