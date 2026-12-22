import type { IHandledMessage } from '../../application/execution-context/execution-context.js';
import type { DomainEvent } from '../../domain/events/domain-event.js';

/**
 * Stamps the envelopes of the events a repository is about to store with the handled message: each
 * event takes the context's `correlationId` and the handled message's id as `causationId`. A context
 * that does not travel with a bus dispatch has no message id, so it leaves the `causationId` as it was
 * recorded, and with no handled message nothing changes. The envelope fields are readonly by design
 * (an event keeps the envelope it was recorded with), so this contained cast is the single place in
 * the kit that rewrites a recorded event.
 */
export function stampEventEnvelopes(events: readonly DomainEvent[], handled: IHandledMessage | undefined): void {
  if (handled === undefined) return;
  for (const event of events) {
    const envelope = event as { correlationId: string; causationId: string | null };
    envelope.correlationId = handled.context.correlationId;
    if (handled.messageId !== null) envelope.causationId = handled.messageId;
  }
}
