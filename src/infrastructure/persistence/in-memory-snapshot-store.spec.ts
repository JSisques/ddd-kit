import { describe, expect, it } from 'vitest';

import type { ISnapshot } from '../../domain/events/snapshot-store.js';
import { InMemorySnapshotStore } from './in-memory-snapshot-store.js';
import { InMemoryUnitOfWork } from './in-memory-unit-of-work.js';

const STREAM = 'orders-1';

function snapshot(version: number, value: number): ISnapshot {
  return { stream: STREAM, version, schemaVersion: 1, state: { value }, takenAt: new Date('2026-12-21T00:00:00Z') };
}

describe('InMemorySnapshotStore', () => {
  it('loads an unknown stream as null', async () => {
    const store = new InMemorySnapshotStore();

    expect(await store.load('unknown')).toBeNull();
  });

  it('saves a snapshot and loads it back for the same stream', async () => {
    const store = new InMemorySnapshotStore();
    const saved = snapshot(3, 3);

    await store.save(saved);

    expect(await store.load(STREAM)).toEqual(saved);
  });

  it('keeps its own copy of the state, whoever changes the saved or the loaded one', async () => {
    const store = new InMemorySnapshotStore();
    const saved = { stream: STREAM, version: 2, schemaVersion: 1, state: { items: [1, 2] }, takenAt: new Date('2026-12-21T00:00:00Z') };
    await store.save(saved);

    saved.state.items.push(3);
    const loaded = await store.load(STREAM);
    (loaded?.state as { items: number[] }).items.push(4);

    expect((await store.load(STREAM))?.state).toEqual({ items: [1, 2] });
  });

  it('keeps its own copy of a state staged in a unit of work', async () => {
    const unitOfWork = new InMemoryUnitOfWork();
    const store = new InMemorySnapshotStore(unitOfWork);

    await unitOfWork.run(async () => {
      await store.save(snapshot(2, 2));
      const staged = await store.load(STREAM);
      (staged?.state as { value: number }).value = 9;
    });

    expect((await store.load(STREAM))?.state).toEqual({ value: 2 });
  });

  it('replaces the previous snapshot of the stream, so load returns the latest', async () => {
    const store = new InMemorySnapshotStore();
    await store.save(snapshot(2, 2));

    await store.save(snapshot(5, 5));

    expect((await store.load(STREAM))?.version).toBe(5);
  });
});