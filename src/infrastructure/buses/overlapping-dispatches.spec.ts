import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { IExecutionContext } from '../../application/execution-context/execution-context.js';
import { DomainEvent, generateEventMetadata } from '../../domain/events/domain-event.js';

const ADMIN: IExecutionContext = {
  correlationId: 'corr-admin',
  causationId: null,
  userId: 'admin',
  tenantId: 'tenant-admin',
};
const OCCURRED_AT = new Date('2026-01-01T00:00:00Z');

class SomethingHappened extends DomainEvent<undefined> {
  static readonly EVENT_NAME = 'SOMETHING_HAPPENED';

  constructor() {
    super(
      generateEventMetadata({ occurredAt: OCCURRED_AT, aggregateId: 'a', aggregateType: 'A', aggregateVersion: 1 }),
      undefined,
    );
  }
}

/** Loads the modules again, so each test gets the store the runtime gives by default. */
async function load() {
  vi.resetModules();
  const { Command } = await import('../../application/commands/command.js');
  const { generateIntegrationEvent } = await import('../../application/events/integration-event.js');
  const { currentExecutionContext } = await import('../../application/execution-context/execution-context-store.js');
  const { InMemoryCommandBus } = await import('./in-memory-command-bus.js');
  const { InMemoryEventBus } = await import('./in-memory-event-bus.js');
  class Slow extends Command {}
  class Unrelated extends Command {}
  const bus = new InMemoryCommandBus();
  const events = new InMemoryEventBus();
  const seen: (IExecutionContext | undefined)[] = [];
  bus.register(Unrelated, {
    execute: async () => {
      seen.push(currentExecutionContext());
    },
  });
  events.subscribe(SomethingHappened, {
    handle: async () => {
      seen.push(currentExecutionContext());
    },
  });
  /** Runs `act` while a command of the admin is still being handled. */
  const whileAdminWaits = async (act: () => Promise<unknown>): Promise<void> => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    bus.register(Slow, { execute: () => gate });
    const slow = bus.dispatch(new Slow(), ADMIN);
    await act();
    release();
    await slow;
  };
  return { bus, events, seen, whileAdminWaits, generateIntegrationEvent, currentExecutionContext, Slow, Unrelated };
}

describe('dispatches that overlap, with the default context store', () => {
  it('inherit nothing from each other', async () => {
    const { bus, seen, whileAdminWaits, Unrelated } = await load();

    await whileAdminWaits(() => bus.dispatch(new Unrelated()));

    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ causationId: null, userId: null, tenantId: null });
    expect(seen[0]?.correlationId).not.toBe('corr-admin');
  });

  it('still hand the user and tenant down to a nested dispatch', async () => {
    const { bus, seen, Slow, Unrelated } = await load();
    bus.register(Slow, {
      execute: async () => {
        await Promise.resolve();
        await bus.dispatch(new Unrelated());
      },
    });

    await bus.dispatch(new Slow(), ADMIN);

    expect(seen[0]).toMatchObject({ correlationId: 'corr-admin', userId: 'admin', tenantId: 'tenant-admin' });
  });
});

describe('dispatches that overlap, on a runtime without AsyncLocalStorage', () => {
  beforeEach(() => {
    vi.spyOn(process, 'getBuiltinModule').mockReturnValue(undefined as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('never inherit the user or the tenant, in a command, a domain event or an integration event', async () => {
    const { bus, events, seen, whileAdminWaits, generateIntegrationEvent, Unrelated } = await load();
    let tenantId: string | null = 'unset';

    await whileAdminWaits(async () => {
      await bus.dispatch(new Unrelated());
      await events.publish([new SomethingHappened()]);
      ({ tenantId } = generateIntegrationEvent({ name: 'happened', occurredAt: OCCURRED_AT, payload: {} }));
    });

    expect(seen).toHaveLength(2);
    for (const context of seen) expect(context).toMatchObject({ userId: null, tenantId: null });
    expect(tenantId).toBeNull();
  });

  it('keep the context they are given', async () => {
    const { bus, seen, Unrelated } = await load();

    await bus.dispatch(new Unrelated(), ADMIN);

    expect(seen).toEqual([ADMIN]);
  });
});
