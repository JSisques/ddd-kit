/**
 * Port that remembers processed `eventId`s ([ADR-0016](../../../docs/decisions/0016-integration-events-travel-through-an-outbox-and-an-inbox.md),
 * issue #36): delivery across the boundary is at least once, so the same integration event can
 * arrive more than once; the inbox is what lets the consumer drop the duplicates. It only stores
 * ids — no pruning or capacity semantics are specified — and the duplicate-dropping event-bus
 * middleware (`src/infrastructure/messaging/duplicate-drop-middleware.ts`) reads it on arrival and
 * marks it after the handler succeeds.
 */
export interface IInbox {
  /**
   * Whether `eventId` was already processed: true once {@link markProcessed} recorded it.
   * Resolves with false for an id nobody marked.
   */
  isProcessed(eventId: string): Promise<boolean>;

  /**
   * Records `eventId` as processed, so {@link isProcessed} answers true for it. Idempotent:
   * marking the same id twice changes nothing and raises no error.
   */
  markProcessed(eventId: string): Promise<void>;
}