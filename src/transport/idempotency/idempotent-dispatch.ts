import type { IInbox } from '../../application/messages/inbox.js';
import { MessageInProgressException } from '../../application/messages/message-in-progress.exception.js';
import { runClaimed } from '../../application/messages/run-claimed.js';

/** The header the client sends to make a command safe to repeat ([ADR-0020](../../../docs/decisions/0020-transport-and-presentation-edges.md)). */
const IDEMPOTENCY_KEY_HEADER = 'idempotency-key';

/** Keeps the inbox ids of requests apart from event ids, which may share the inbox. */
const INBOX_ID_PREFIX = 'idempotency-key';

/** What happened when the request went through: the command ran and gave `result`, or a repeated key dropped it. */
export type IdempotentDispatchResult<T> =
  | { readonly dispatched: true; readonly result: T }
  | { readonly dispatched: false };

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
  readonly dispatch: () => Promise<T>;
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
 */
export async function dispatchIdempotently<T>({
  headers,
  inbox,
  scope,
  dispatch,
}: IIdempotentDispatchOptions<T>): Promise<IdempotentDispatchResult<T>> {
  const key = readIdempotencyKey(headers);
  const id = key === undefined ? undefined : toInboxId(scope, key);
  if (id === undefined) return { dispatched: true, result: await dispatch() };

  const claim = await inbox.claim(id);
  if (claim.status === 'processed') return { dispatched: false };
  if (claim.status === 'in-progress') throw new MessageInProgressException('A request with this Idempotency-Key');

  const result = await runClaimed(inbox, id, dispatch);
  await inbox.complete(id);
  return { dispatched: true, result };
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