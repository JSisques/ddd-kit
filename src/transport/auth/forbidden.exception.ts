import {
  ApplicationException,
  type IApplicationExceptionOptions,
} from '../../application/exceptions/application.exception.js';

/**
 * The user is known but does not hold the permission the operation needs, as when `IAuthorizer.can`
 * resolves false. Answers 403 by default. The message is always the same, so the client never learns
 * which permission was missing; pass an error as `cause` to keep that for the logs.
 */
export class ForbiddenException extends ApplicationException<typeof ForbiddenException.CODE> {
  static readonly CODE = 'FORBIDDEN';

  constructor(options: IApplicationExceptionOptions = {}) {
    super(ForbiddenException.CODE, 'You do not have permission to do this', options);
  }
}
