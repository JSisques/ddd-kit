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
 * JSON on the wire. `deserialize` fails loudly when the wire data is malformed: it is not JSON, it
 * carries another name, or its envelope breaks the rules of `generateIntegrationEvent`. No field is
 * defaulted, because an event without its own `eventId` would defeat the inbox. It then resolves the
 * name and the version through the registry, fails when no contract is registered or the payload does
 * not match its schema, and returns the payload as the schema outputs it. The schema must be
 * synchronous, because the port is.
 */
export class JsonMessageSerializer implements IMessageSerializer {
  constructor(private readonly registry: EventNameRegistry) {}

  serialize(event: IntegrationEvent): string {
    return JSON.stringify(event);
  }

  deserialize(name: string, payload: string): IntegrationEvent {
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
    const event = generateIntegrationEvent({
      eventId: wire.eventId,
      name,
      version: wire.version,
      occurredAt: new Date(wire.occurredAt),
      correlationId: wire.correlationId,
      causationId: nullableString('causationId', wire.causationId),
      tenantId: nullableString('tenantId', wire.tenantId),
      payload: wire.payload,
    });
    return { ...event, payload: this.validatePayload(event) };
  }

  private validatePayload({ name, version, payload }: IntegrationEvent): unknown {
    const contract = this.registry.resolve(name, version);
    if (contract === undefined) {
      throw new Error(`JsonMessageSerializer: no contract registered for "${name}" version ${version}`);
    }
    const result = contract.payload['~standard'].validate(payload);
    if (result instanceof Promise) {
      throw new TypeError(`JsonMessageSerializer: the schema of "${name}" version ${version} must be synchronous`);
    }
    if (result.issues !== undefined) {
      const issues = result.issues.map((issue) => issue.message).join('; ');
      throw new Error(`JsonMessageSerializer: the payload of "${name}" version ${version} is not valid: ${issues}`);
    }
    return result.value;
  }
}
