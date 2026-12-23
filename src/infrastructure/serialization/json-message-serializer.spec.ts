import { describe, expect, it } from 'vitest';

import type { IMessageSerializer } from '../../application/messages/message-serializer.js';
import { generateIntegrationEvent } from '../../application/events/integration-event.js';
import type { IStandardSchemaV1 } from '../../application/validation/standard-schema.js';
import { EventNameRegistry } from '../../application/messages/event-name-registry.js';
import { JsonMessageSerializer } from './json-message-serializer.js';

interface IOrderShippedPayload {
  readonly orderId: string;
  readonly trackingId: string;
}

/** Stands in for a schema of Zod, Valibot or ArkType: both ids must be strings, and other keys are dropped. */
const orderShippedPayload: IStandardSchemaV1<unknown, IOrderShippedPayload> = {
  '~standard': {
    version: 1,
    vendor: 'spec',
    validate: (value) => {
      const { orderId, trackingId } = value as Partial<IOrderShippedPayload>;
      if (typeof orderId !== 'string') return { issues: [{ message: 'orderId must be a string', path: ['orderId'] }] };
      if (typeof trackingId !== 'string') return { issues: [{ message: 'trackingId must be a string', path: ['trackingId'] }] };
      return { value: { orderId, trackingId } };
    },
  },
};

const ORDER_SHIPPED = generateIntegrationEvent({
  name: 'ORDER_SHIPPED',
  occurredAt: new Date('2026-01-02T03:04:05.678Z'),
  payload: { orderId: 'order-1', trackingId: 't-9' },
  eventId: '0194a4c8-6b2f-7c1a-9f3e-2b8d1e0f5a6c',
  version: 2,
  correlationId: 'corr-1',
  causationId: 'command-1',
  tenantId: 'tenant-1',
});

function serializerWithRegistry(): { serializer: JsonMessageSerializer } {
  const registry = new EventNameRegistry();
  registry.register({ name: 'ORDER_SHIPPED', version: 2, payload: orderShippedPayload });
  return { serializer: new JsonMessageSerializer(registry) };
}

describe('JsonMessageSerializer', () => {
  it('implements the IMessageSerializer port', () => {
    const { serializer } = serializerWithRegistry();

    // Compile-time conformance check: this assignment fails typecheck if the port and the adapter diverge.
    const port: IMessageSerializer = serializer;
    expect(typeof port.serialize).toBe('function');
    expect(typeof port.deserialize).toBe('function');
  });

  it('serializes the event as JSON, with occurredAt as an ISO string', () => {
    const { serializer } = serializerWithRegistry();

    const wire = serializer.serialize(ORDER_SHIPPED);

    expect(JSON.parse(wire)).toEqual({
      eventId: ORDER_SHIPPED.eventId,
      name: 'ORDER_SHIPPED',
      version: 2,
      occurredAt: '2026-01-02T03:04:05.678Z',
      correlationId: 'corr-1',
      causationId: 'command-1',
      tenantId: 'tenant-1',
      payload: { orderId: 'order-1', trackingId: 't-9' },
    });
  });

  it('round-trips: deserialize restores every field of the event', () => {
    const { serializer } = serializerWithRegistry();

    const restored = serializer.deserialize('ORDER_SHIPPED', serializer.serialize(ORDER_SHIPPED));

    expect(restored.eventId).toBe(ORDER_SHIPPED.eventId);
    expect(restored.name).toBe('ORDER_SHIPPED');
    expect(restored.version).toBe(2);
    expect(restored.occurredAt).toBeInstanceOf(Date);
    expect(restored.occurredAt.getTime()).toBe(ORDER_SHIPPED.occurredAt.getTime());
    expect(restored.payload).toEqual({ orderId: 'order-1', trackingId: 't-9' });
    expect(restored).toMatchObject({ correlationId: 'corr-1', causationId: 'command-1', tenantId: 'tenant-1' });
  });

  it('throws on deserialize when the name is not registered in the registry', () => {
    const { serializer } = serializerWithRegistry();
    const wire = serializer.serialize({ ...ORDER_SHIPPED, name: 'UNKNOWN' });

    expect(() => serializer.deserialize('UNKNOWN', wire)).toThrow(
      'JsonMessageSerializer: no contract registered for "UNKNOWN" version 2',
    );
  });

  it('throws on deserialize when the version of the message is not registered', () => {
    const { serializer } = serializerWithRegistry();
    const wire = serializer.serialize({ ...ORDER_SHIPPED, version: 3 });

    expect(() => serializer.deserialize('ORDER_SHIPPED', wire)).toThrow(
      'JsonMessageSerializer: no contract registered for "ORDER_SHIPPED" version 3',
    );
  });

  it('throws on deserialize when the payload does not match the schema of its version', () => {
    const { serializer } = serializerWithRegistry();
    const wire = serializer.serialize({ ...ORDER_SHIPPED, payload: { orderId: 7, trackingId: 't-9' } });

    expect(() => serializer.deserialize('ORDER_SHIPPED', wire)).toThrow(
      'JsonMessageSerializer: the payload of "ORDER_SHIPPED" version 2 is not valid: orderId must be a string',
    );
  });

  it('returns the payload as the schema outputs it', () => {
    const { serializer } = serializerWithRegistry();
    const wire = serializer.serialize({ ...ORDER_SHIPPED, payload: { orderId: 'order-1', trackingId: 't-9', extra: 1 } });

    expect(serializer.deserialize('ORDER_SHIPPED', wire).payload).toEqual({ orderId: 'order-1', trackingId: 't-9' });
  });

  it('throws on deserialize when the schema is asynchronous', () => {
    const registry = new EventNameRegistry();
    registry.register({
      name: 'ORDER_SHIPPED',
      version: 2,
      payload: { '~standard': { version: 1, vendor: 'spec', validate: async (value) => ({ value }) } },
    });
    const serializer = new JsonMessageSerializer(registry);

    expect(() => serializer.deserialize('ORDER_SHIPPED', serializer.serialize(ORDER_SHIPPED))).toThrow(
      'JsonMessageSerializer: the schema of "ORDER_SHIPPED" version 2 must be synchronous',
    );
  });

  it('throws on deserialize when the wire payload is not valid JSON', () => {
    const { serializer } = serializerWithRegistry();

    expect(() => serializer.deserialize('ORDER_SHIPPED', '{not json')).toThrow();
  });

  it.each(['{}', '5', 'null', '[]', '"text"'])('throws on deserialize when the wire data is %s, not an event', (wire) => {
    const { serializer } = serializerWithRegistry();

    expect(() => serializer.deserialize('ORDER_SHIPPED', wire)).toThrow(TypeError);
  });

  it.each([
    ['eventId', undefined],
    ['eventId', ''],
    ['eventId', 'not-a-uuid'],
    ['eventId', null],
    ['name', undefined],
    ['version', undefined],
    ['version', null],
    ['version', 0],
    ['version', '2'],
    ['occurredAt', undefined],
    ['occurredAt', null],
    ['occurredAt', 0],
    ['occurredAt', 'not a date'],
    ['correlationId', undefined],
    ['correlationId', ' '],
    ['causationId', undefined],
    ['tenantId', undefined],
    ['tenantId', 5],
  ])('throws on deserialize when %s is %j', (field, value) => {
    const { serializer } = serializerWithRegistry();
    const wire = JSON.stringify({ ...ORDER_SHIPPED, [field]: value });

    expect(() => serializer.deserialize('ORDER_SHIPPED', wire)).toThrow(TypeError);
  });

  it('throws on deserialize when the event on the wire has another name', () => {
    const { serializer } = serializerWithRegistry();
    const wire = JSON.stringify({ ...ORDER_SHIPPED, name: 'OTHER' });

    expect(() => serializer.deserialize('ORDER_SHIPPED', wire)).toThrow(
      'JsonMessageSerializer: expected an event named "ORDER_SHIPPED", received "OTHER"',
    );
  });
});
