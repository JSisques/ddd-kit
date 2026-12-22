import type { IStoredEvent } from '../../domain/events/event-store.js';

/**
 * A read-model projection ([ADR-0019](../../../docs/decisions/0019-projections-rebuild-from-the-global-stream-sagas-wait-for-design.md)):
 * consumes events and updates a read model owned by the implementation. Its checkpoint is a
 * position of `IEventStore.readAll` ([ADR-0015](../../../docs/decisions/0015-persistence-unit-of-work-event-store-and-snapshots.md)):
 * the highest position consumed so far, so a consumption that stops resumes from the last
 * checkpoint. Rebuilding clears the read model and reads the whole global stream again.
 */
export interface IProjection {
  /**
   * The highest `readAll` position consumed so far; `0` when nothing was consumed or after a
   * rebuild. Consumption resumes after it: `readAll(projection.checkpoint)` excludes that position,
   * so each event is applied once.
   */
  readonly checkpoint: number;

  /**
   * Consumes `events` in the global order of `readAll` and updates the read model. Once it resolves
   * the checkpoint is the highest position consumed, so the next consumption resumes after it.
   * Rejects when the read model cannot be updated. The caller awaits one batch before sending the
   * next, so batches never overlap.
   */
  project(events: readonly IStoredEvent[]): Promise<void>;

  /**
   * Clears the read model and resets the checkpoint to `0`: the next consumption reads the whole
   * global stream, `readAll(0)`. The caller awaits it before sending a batch.
   */
  rebuild(): Promise<void>;
}