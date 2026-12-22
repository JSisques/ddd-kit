import { generateIntegrationEvent, type IntegrationEvent } from '../../application/events/integration-event.js';
import type { EventNameRegistry } from '../../application/messages/event-name-registry.js';
import type { IMessageSerializer } from '../../application/messages/message-serializer.js';

function nullableString(field: string, value: unknown): string | null {
  if (value !== null && typeof value !== 'string') {
    throw new TypeError(`JsonMessageSerializer: ${field} must be a string or null`);
  }
  return value;
}

/**
 * Default `IMessageSerializer` of [ADR-0016](../../../docs/decisions/0016-integration-events-travel-through-an-outbox-and-an-inbox.md):
 * JSON on the wire. `deserialize` resolves `name` through the registry and fails loudly when the class
 * is not registered (a message whose class is unknown cannot be reconstructed with type) or when the
 * wire data is malformed: it is not JSON, it carries another name, or its envelope breaks the rules
 * of `generateIntegrationEvent`. No field is defaulted, because an event without its own `eventId`
 * would defeat the inbox. The payload is not checked: its shape belongs to the contract.
 */
export class JsonMessageSerializer implements IMessageSerializer {
  constructor(private readonly registry: EventNameRegistry) {}

  serialize(event: IntegrationEvent): string {
    return JSON.stringify(event);
  }

  deserialize(name: string, payload: string): IntegrationEvent {
    if (this.registry.resolve(name) === undefined) {
      throw new Error(`JsonMessageSerializer: no event class registered for name "${name}"`);
    }
    const parsed: unknown = JSON.parse(payload);
    if (typeof parsed !== 'object' || parsed === null) {
      throw new TypeError('JsonMessageSerializer: the message must be a JSON object');
    }
    const wire = parsed as Partial<Record<keyof IntegrationEvent, unknown>>;
    if (wire.name !== name) {
      throw new TypeError(`JsonMessageSerializer: expected an event named "${name}", received ${JSON.stringify(wire.name)}`);
    }
    // Checked here because `generateIntegrationEvent` fills in a missing id, version or context, and `new Date` accepts null.
    if (typeof wire.eventId !== 'string' || wire.eventId === '') {
      throw new TypeError('JsonMessageSerializer: eventId must be a non-empty string');
    }
    if (typeof wire.version !== 'number') {
      throw new TypeError('JsonMessageSerializer: version must be a number');
    }
    if (typeof wire.occurredAt !== 'string') {
      throw new TypeError('JsonMessageSerializer: occurredAt must be a date string');
    }
    if (typeof wire.correlationId !== 'string') {
      throw new TypeError('JsonMessageSerializer: correlationId must be a string');
    }
    return generateIntegrationEvent({
      eventId: wire.eventId,
      name,
      version: wire.version,
      occurredAt: new Date(wire.occurredAt),
      correlationId: wire.correlationId,
      causationId: nullableString('causationId', wire.causationId),
      tenantId: nullableString('tenantId', wire.tenantId),
      payload: wire.payload,
    });
  }
}
