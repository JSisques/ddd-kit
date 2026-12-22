import { describe, expect, it } from 'vitest';

import type { IStandardSchemaV1 } from '../validation/standard-schema.js';
import { EventNameRegistry } from './event-name-registry.js';

const anyPayload = (): IStandardSchemaV1 => ({
  '~standard': { version: 1, vendor: 'spec', validate: (value) => ({ value }) },
});

const ORDER_SHIPPED = { name: 'ORDER_SHIPPED', version: 1, payload: anyPayload() };
const ORDER_SHIPPED_V2 = { name: 'ORDER_SHIPPED', version: 2, payload: anyPayload() };

describe('EventNameRegistry', () => {
  it('keeps two versions of one contract apart', () => {
    const registry = new EventNameRegistry();

    registry.register(ORDER_SHIPPED);
    registry.register(ORDER_SHIPPED_V2);

    expect(registry.resolve('ORDER_SHIPPED', 1)?.payload).toBe(ORDER_SHIPPED.payload);
    expect(registry.resolve('ORDER_SHIPPED', 2)?.payload).toBe(ORDER_SHIPPED_V2.payload);
  });

  it('resolves an unknown name or version to undefined', () => {
    const registry = new EventNameRegistry();
    registry.register(ORDER_SHIPPED);

    expect(registry.resolve('PAYMENT_RECEIVED', 1)).toBeUndefined();
    expect(registry.resolve('ORDER_SHIPPED', 2)).toBeUndefined();
  });

  it('throws when a name and version are registered again with another schema', () => {
    const registry = new EventNameRegistry();
    registry.register(ORDER_SHIPPED);

    expect(() => registry.register({ ...ORDER_SHIPPED, payload: anyPayload() })).toThrow(
      'EventNameRegistry: "ORDER_SHIPPED" version 1 is already registered with a different schema',
    );
    expect(registry.resolve('ORDER_SHIPPED', 1)?.payload).toBe(ORDER_SHIPPED.payload);
  });

  it('accepts registering the same contract again', () => {
    const registry = new EventNameRegistry();
    registry.register(ORDER_SHIPPED);

    expect(() => registry.register({ ...ORDER_SHIPPED })).not.toThrow();
  });

  it.each(['', '  '])('rejects the empty name %j', (name) => {
    expect(() => new EventNameRegistry().register({ ...ORDER_SHIPPED, name })).toThrow(TypeError);
  });

  it.each([0, -1, 1.5, Number.NaN])('rejects the version %s', (version) => {
    expect(() => new EventNameRegistry().register({ ...ORDER_SHIPPED, version })).toThrow(TypeError);
  });
});
