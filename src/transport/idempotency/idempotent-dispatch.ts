import type { IInbox, InboxReleaseErrorHandler } from '../../application/messages/inbox.js';
import { MessageInProgressException } from '../../application/messages/message-in-progress.exception.js';
import { runClaimed } from '../../application/messages/run-claimed.js';
import { IdempotencyKeyReusedException } from './idempotency-key-reused.exception.js';

/** The header the client sends to make a command safe to repeat ([ADR-0020](../../../docs/decisions/0020-transport-and-presentation-edges.md)). */
const IDEMPOTENCY_KEY_HEADER = 'idempotency-key';

/** Keeps the inbox ids of requests apart from event ids, which may share the inbox. */
const INBOX_ID_PREFIX = 'idempotency-key';

/** The `result` of the command; `dispatched` is false when it is the stored one of an earlier request. */
export interface IIdempotentDispatchResult<T> {
  readonly dispatched: boolean;
  readonly result: T;
}

/** What the inbox keeps for a processed key. */
interface IStoredDispatch<T> {
  readonly fingerprint: string;
  readonly result: T;
}

/**
 * Who sent the key and for which command: the same key under another scope is another request.
 * `userId` and `tenantId` are those of the execution context; `operation` names the command.
 */
export interface IIdempotencyScope {
  readonly operation: string;
  readonly userId: string | null;
  readonly tenantId: string | null;
}

/** What {@link dispatchIdempotently} needs to run a request once. */
export interface IIdempotentDispatchOptions<T> {
  readonly headers: RequestHeaders;
  readonly inbox: IInbox;
  readonly scope: IIdempotencyScope;
  /**
   * What the request asks for, as JSON data; the same key with another payload is rejected. A `Map`, a
   * `Set`, `NaN` or an infinite number in it throws a `TypeError` before the command runs, because JSON
   * would write different ones alike. A property that is `undefined` counts as missing.
   */
  readonly payload: unknown;
  readonly dispatch: () => Promise<T>;
  /**
   * Told when the claim of a failed command could not be released, so the key is stuck until the claim
   * expires. The id it gets holds the scope and the key as the client sent it.
   */
  readonly onReleaseError?: InboxReleaseErrorHandler | undefined;
}

/** Request headers as a plain record; frameworks may give a header name as a string or a list of strings. */
export type RequestHeaders = Readonly<Record<string, string | readonly string[] | undefined>>;

/**
 * Runs `dispatch` unless the request already arrived with a processed `Idempotency-Key`
 * ([ADR-0020](../../../docs/decisions/0020-transport-and-presentation-edges.md), issue #45): the inbox
 * ([ADR-0024](../../../docs/decisions/0024-the-inbox-claims-a-message-before-the-work-runs.md)) remembers
 * the key together with its `scope`, so a request repeated by the same user, tenant and operation does
 * not repeat the command. The header lookup is case-insensitive, and a missing or empty key dispatches
 * normally. The key is claimed before `dispatch` runs: a simultaneous request with the same key throws
 * `MessageInProgressException`, a failing command releases the key so the retry runs it again, and a
 * failing `complete` keeps the claim so the command does not run twice.
 *
 * The result is stored with the key, together with a SHA-256 of the JSON of `payload` (never the payload,
 * which may hold personal data). A repeated request gets that result back, so it must survive the
 * serialization of the inbox adapter, and the adapter keeps it as long as it keeps the key. The same key
 * and scope with another payload throws `IdempotencyKeyReusedException`; the JSON is compared as written,
 * so the same properties in another order count as another payload.
 */
export async function dispatchIdempotently<T>({
  headers,
  inbox,
  scope,
  payload,
  dispatch,
  onReleaseError,
}: IIdempotentDispatchOptions<T>): Promise<IIdempotentDispatchResult<T>> {
  const key = readIdempotencyKey(headers);
  const id = key === undefined ? undefined : toInboxId(scope, key);
  if (id === undefined) return { dispatched: true, result: await dispatch() };

  const fingerprint = await fingerprintOf(payload);
  const claim = await inbox.claim(id);
  if (claim.status === 'processed') {
    const stored = claim.value as IStoredDispatch<T>;
    if (stored.fingerprint !== fingerprint) throw new IdempotencyKeyReusedException();
    return { dispatched: false, result: stored.result };
  }
  if (claim.status === 'in-progress') throw new MessageInProgressException('A request with this Idempotency-Key');

  const result = await runClaimed({ inbox, id, token: claim.token, onReleaseError }, dispatch);
  await inbox.complete(id, claim.token, { fingerprint, result } satisfies IStoredDispatch<T>);
  return { dispatched: true, result };
}

/** SHA-256, in hex, of the JSON of the payload. Throws a `TypeError` for a value that JSON cannot tell apart. */
async function fingerprintOf(payload: unknown): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(payload, assertDistinctInJson));
  const digest = await globalThis.crypto.subtle.digest('SHA-256', json);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** `JSON.stringify` replacer: it writes every `Map` and `Set` as `{}` and every non-finite number as `null`. */
function assertDistinctInJson(key: string, value: unknown): unknown {
  if (value instanceof Map || value instanceof Set || (typeof value === 'number' && !Number.isFinite(value))) {
    const where = key === '' ? 'the payload' : `"${key}" in the payload`;
    throw new TypeError(`dispatchIdempotently: requires ${where} to be JSON data, not a Map, a Set or a non-finite number`);
  }
  return value;
}

/** A JSON array, so no value of one part can read as another part. */
function toInboxId({ operation, userId, tenantId }: IIdempotencyScope, key: string): string {
  return JSON.stringify([INBOX_ID_PREFIX, operation, userId, tenantId, key]);
}

function readIdempotencyKey(headers: RequestHeaders): string | undefined {
  for (const [name, value] of Object.entries(headers)) {
    if (name.toLowerCase() !== IDEMPOTENCY_KEY_HEADER) continue;
    const key = (Array.isArray(value) ? value[0] : value)?.trim();
    if (key !== undefined && key !== '') return key;
  }
  return undefined;
}