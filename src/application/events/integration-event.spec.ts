import { describe, expect, it } from 'vitest';

import {
  DEFAULT_INTEGRATION_EVENT_VERSION,
  generateIntegrationEvent,
  type IIntegrationEventInput,
  type IntegrationEvent,
} from './integration-event.js';

const OCCURRED_AT = new Date('2026-01-01T00:00:00Z');
const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const INPUT: IIntegrationEventInput = {
  name: 'order.submitted',
  occurredAt: OCCURRED_AT,
  payload: { orderId: 'order-1' },
};

describe('generateIntegrationEvent', () => {
  it('copies name, occurredAt and payload from the input', () => {
    const event = generateIntegrationEvent(INPUT);

    expect(event.name).toBe('order.submitted');
    expect(event.occurredAt).toBe(OCCURRED_AT);
    expect(event.payload).toEqual({ orderId: 'order-1' });
  });

  it('defaults version to 1 and generates a UUID v7 event id, different on each call', () => {
    const first = generateIntegrationEvent(INPUT);
    const second = generateIntegrationEvent(INPUT);

    expect(first.version).toBe(DEFAULT_INTEGRATION_EVENT_VERSION);
    expect(first.version).toBe(1);
    expect(first.eventId).toMatch(UUID_V7);
    expect(second.eventId).toMatch(UUID_V7);
    expect(first.eventId).not.toBe(second.eventId);
  });

  it('keeps the overrides it is given', () => {
    expect(
      generateIntegrationEvent({
        ...INPUT,
        eventId: '0190a1b2-c3d4-7abc-8def-0123456789ab',
        version: 3,
      }),
    ).toEqual({
      eventId: '0190a1b2-c3d4-7abc-8def-0123456789ab',
      name: 'order.submitted',
      version: 3,
      occurredAt: OCCURRED_AT,
      payload: { orderId: 'order-1' },
    });
  });

  it('is an IntegrationEvent with exactly the five envelope fields', () => {
    const event: IntegrationEvent = generateIntegrationEvent(INPUT);

    expect(Object.keys(event).sort()).toEqual(['eventId', 'name', 'occurredAt', 'payload', 'version']);
  });
});