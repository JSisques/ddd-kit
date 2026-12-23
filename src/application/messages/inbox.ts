/**
 * What {@link IInbox.claim} found: the caller now holds the id under `token`, another run holds it,
 * or the work for it already succeeded, with the `value` it was completed with.
 */
export type InboxClaim =
  | { readonly status: 'claimed'; readonly token: string }
  | { readonly status: 'in-progress' }
  | { readonly status: 'processed'; readonly value: unknown };

/**
 * Called when the work of a claim failed and {@link IInbox.release} failed too, with the error of the
 * release and the id left claimed: until that claim expires, retries get `MessageInProgressException`
 * although nothing runs. It only reports: the caller still gets the error of the work, without waiting
 * for the hook, and an error the hook throws, or a rejected promise it returns, is swallowed.
 */
export type InboxReleaseErrorHandler = (error: unknown, id: string) => void;

/**
 * Port that makes a message run once ([ADR-0016](../../../docs/decisions/0016-integration-events-travel-through-an-outbox-and-an-inbox.md),
 * [ADR-0024](../../../docs/decisions/0024-the-inbox-claims-a-message-before-the-work-runs.md)): delivery
 * across the boundary is at least once and clients repeat requests, sometimes at the same time. A
 * caller claims the id, does the work and then completes the claim, or releases it when the work
 * failed. It stores ids and the value each was completed with, and keeps a value as long as its id. It
 * deletes neither: that is {@link IInboxPruner}, a port of its own.
 *
 * An adapter must let the claim of a crashed process expire, because nothing else completes or
 * releases it and the message would never run. A processed id does not expire with it.
 *
 * Each claim has its own token, so a run that outlives its claim cannot touch the one that replaced it.
 * A token stays current until another claim takes the id: a run that ends after its claim expired, but
 * before anyone else took the id, still completes it.
 */
export interface IInbox {
  /**
   * Claims `id` in one atomic step: of any number of simultaneous calls, only one gets `claimed`,
   * with a token that no other claim of the id ever had. The others get `in-progress`, and after {@link complete} every call gets `processed`.
   */
  claim(id: string): Promise<InboxClaim>;

  /**
   * Marks the id claimed with `token` as processed and stores `value` with it. An adapter may serialize
   * the value, so pass only what survives that. Does nothing when `token` is not the one of the current
   * claim, in one atomic step, so completing twice changes nothing, the value included.
   */
  complete(id: string, token: string, value?: unknown): Promise<void>;

  /**
   * Gives a claim up after a failure, so a retry can claim the id. Does nothing when `token` is not the
   * one of the current claim, in one atomic step, nor to a processed id.
   */
  release(id: string, token: string): Promise<void>;
}

/**
 * Port that deletes old processed ids, so the inbox does not grow with every message. The application
 * decides how long to keep them and when to prune: the kit schedules nothing.
 *
 * A deleted id can be claimed again, so its message runs again if it arrives. Keep the ids for longer
 * than the broker can redeliver a message, and than a client can repeat an idempotency key when the
 * inbox stores those too.
 */
export interface IInboxPruner {
  /**
   * Deletes the ids processed before `processedBefore`, with their values, and returns how many. An id
   * processed exactly then stays. Never touches a claim in progress, whatever its age.
   */
  prune(processedBefore: Date): Promise<number>;
}
