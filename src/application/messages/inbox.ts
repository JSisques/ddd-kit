/**
 * What {@link IInbox.claim} found: the caller now holds the id, another run holds it, or the work
 * for it already succeeded, with the `value` it was completed with.
 */
export type InboxClaim =
  | { readonly status: 'claimed' }
  | { readonly status: 'in-progress' }
  | { readonly status: 'processed'; readonly value: unknown };

/**
 * Port that makes a message run once ([ADR-0016](../../../docs/decisions/0016-integration-events-travel-through-an-outbox-and-an-inbox.md),
 * [ADR-0024](../../../docs/decisions/0024-the-inbox-claims-a-message-before-the-work-runs.md)): delivery
 * across the boundary is at least once and clients repeat requests, sometimes at the same time. A
 * caller claims the id, does the work and then completes the claim, or releases it when the work
 * failed. It stores ids and
 * the value each was completed with — no pruning or capacity semantics are specified, and a value is kept
 * as long as its id.
 *
 * An adapter must let the claim of a crashed process expire, because nothing else completes or
 * releases it and the message would never run. A processed id does not expire with it.
 */
export interface IInbox {
  /**
   * Claims `id` in one atomic step: of any number of simultaneous calls, only one gets `claimed`.
   * The others get `in-progress`, and after {@link complete} every call gets `processed`.
   */
  claim(id: string): Promise<InboxClaim>;

  /**
   * Marks a claimed id as processed and stores `value` with it. An adapter may serialize the value, so
   * pass only what survives that. Idempotent: completing an id twice changes nothing, its value included.
   */
  complete(id: string, value?: unknown): Promise<void>;

  /** Gives a claim up after a failure, so a retry can claim the id. Does nothing to a processed id. */
  release(id: string): Promise<void>;
}
