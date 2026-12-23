import { ApplicationException } from '../exceptions/application.exception.js';

/**
 * Thrown for a duplicate that arrives while the first run of the same message is still going. It is
 * not dropped, because the first run can still fail: the sender has to deliver or request it again.
 */
export class MessageInProgressException extends ApplicationException<typeof MessageInProgressException.CODE> {
  static readonly CODE = 'MESSAGE_IN_PROGRESS';

  constructor(subject: string) {
    super(MessageInProgressException.CODE, `${subject} is still being processed`);
  }
}
