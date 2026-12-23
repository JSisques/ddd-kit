import type { IntegrationEvent } from '../events/integration-event.js';

/**
 * Converts an integration event to and from its wire format ([ADR-0016](../../../docs/decisions/0016-integration-events-travel-through-an-outbox-and-an-inbox.md)).
 * `deserialize` needs to know the contract behind a message, so an implementation resolves its name and
 * version through an `EventNameRegistry` and checks the payload with the schema registered there.
 */
export interface IMessageSerializer {
  /** Wire format of the event. */
  serialize(event: IntegrationEvent): string;
  /** Reconstructs the event from the wire format; throws when its name and version are not registered or the payload does not match the contract. */
  deserialize(name: string, payload: string): IntegrationEvent;
}