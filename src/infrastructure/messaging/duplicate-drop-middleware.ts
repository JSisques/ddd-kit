import type { IntegrationEvent } from '../../application/events/integration-event.js';
import type { IInbox, InboxReleaseErrorHandler } from '../../application/messages/inbox.js';
import { MessageInProgressException } from '../../application/messages/message-in-progress.exception.js';
import { runClaimed } from '../../application/messages/run-claimed.js';
import type { IBusMiddleware } from '../../application/middleware/bus-middleware.js';

/** Options of {@link DuplicateDropEventBusMiddleware}. */
export interface IDuplicateDropOptions {
  /** Told when the claim of a failed handler could not be released, so its event is stuck until the claim expires. */
  readonly onReleaseError?: InboxReleaseErrorHandler | undefined;
}

/**
 * Drops integration events that were already processed ([ADR-0016](../../../docs/decisions/0016-integration-events-travel-through-an-outbox-and-an-inbox.md),
 * [ADR-0024](../../../docs/decisions/0024-the-inbox-claims-a-message-before-the-work-runs.md)): delivery
 * is at least once, so the same `eventId` can arrive again. The middleware claims the id before the
 * handler runs and resolves a processed duplicate without calling `next`. The claim is completed once
 * the rest of the chain and the handler succeed (`next` resolves), which is how the bus reports handler
 * success. A failing handler propagates its error unchanged and releases the claim, so a redelivery
 * retries it. If `complete` fails after the handler succeeded, its error propagates and the claim is
 * kept, so the handler does not run again while the claim lasts.
 *
 * A duplicate that arrives while the first delivery is still running throws
 * `MessageInProgressException`: acknowledging it would lose the message if the first run failed, so
 * the consumer must let the broker deliver it again. That includes a handler that delivers its own event.
 *
 * The middleware carries one `IntegrationEvent` per invocation, not the batch the event bus hands
 * to `publish` middleware: the chain's `next` takes no arguments and closes over the original
 * message, so a batch-carrying middleware could not drop individual events from what the handler
 * sees. Register it with `InMemoryMessageConsumer.use`, or on any pipeline that delivers one integration
 * event at a time: the claim is per event delivery, so it covers everything that delivery runs.
 */
export class DuplicateDropEventBusMiddleware implements IBusMiddleware<IntegrationEvent, unknown> {
  constructor(
    private readonly inbox: IInbox,
    private readonly options: IDuplicateDropOptions = {},
  ) {}

  async handle(event: IntegrationEvent, next: () => Promise<unknown>): Promise<unknown> {
    const claim = await this.inbox.claim(event.eventId);
    if (claim.status === 'processed') return undefined;
    if (claim.status === 'in-progress') throw new MessageInProgressException(`Event ${event.eventId}`);
    const { onReleaseError } = this.options;
    const result = await runClaimed(
      { inbox: this.inbox, id: event.eventId, token: claim.token, onReleaseError },
      next,
    );
    await this.inbox.complete(event.eventId, claim.token);
    return result;
  }
}