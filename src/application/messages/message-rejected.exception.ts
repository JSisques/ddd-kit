import { ApplicationException } from '../exceptions/application.exception.js';

/**
 * Thrown by an `IMessagePublisher` when the message itself can never be published — too large,
 * not serializable, refused by the broker's schema — so trying it again is pointless. The original
 * failure goes in `cause`. An outage must not be reported with it: `OutboxRelay` sends a rejected
 * message to the dead letter queue and keeps every other failed one pending.
 */
export class MessageRejectedException extends ApplicationException<typeof MessageRejectedException.CODE> {
  static readonly CODE = 'MESSAGE_REJECTED';

  constructor(reason: string, cause?: unknown) {
    super(MessageRejectedException.CODE, `Message rejected: ${reason}`, { cause });
  }
}
