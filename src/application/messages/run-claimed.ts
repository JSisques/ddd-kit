import type { IInbox, InboxReleaseErrorHandler } from './inbox.js';

/** The claim that {@link runClaimed} releases when the work fails. */
interface IHeldClaim {
  readonly inbox: IInbox;
  readonly id: string;
  readonly token: string;
  readonly onReleaseError?: InboxReleaseErrorHandler | undefined;
}

/**
 * Runs the work of an id already claimed, releasing the claim when the work fails. When the release
 * fails too, its error goes to `onReleaseError` and the one of the work is thrown. The
 * caller completes the claim: a failing `complete` must not release, or a retry would run the work twice.
 */
export async function runClaimed<T>(claim: IHeldClaim, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    try {
      await claim.inbox.release(claim.id, claim.token);
    } catch (releaseError) {
      // The error of the work matters more; the claim is left to expire.
      reportReleaseError(claim, releaseError);
    }
    throw error;
  }
}

function reportReleaseError({ id, onReleaseError }: IHeldClaim, error: unknown): void {
  try {
    const reported: unknown = onReleaseError?.(error, id);
    // Contains the rejection of an async hook, without waiting for it.
    Promise.resolve(reported).catch(() => undefined);
  } catch {
    // The hook must never replace the error of the work.
  }
}
