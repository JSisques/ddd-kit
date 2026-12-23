import type { IInbox } from './inbox.js';

/**
 * Runs the work of an id already claimed in `inbox` with `token`, releasing the claim when the work fails. The
 * caller completes the claim: a failing `complete` must not release, or a retry would run the work twice.
 */
export async function runClaimed<T>(
  inbox: IInbox,
  id: string,
  token: string,
  work: () => Promise<T>,
): Promise<T> {
  try {
    return await work();
  } catch (error) {
    try {
      await inbox.release(id, token);
    } catch {
      // The error of the work matters more; the claim is left to expire.
    }
    throw error;
  }
}
