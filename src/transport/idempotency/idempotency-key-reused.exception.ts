import { ApplicationException } from '../../application/exceptions/application.exception.js';

/** Thrown when an `Idempotency-Key` already processed arrives again with another payload. */
export class IdempotencyKeyReusedException extends ApplicationException<typeof IdempotencyKeyReusedException.CODE> {
  static readonly CODE = 'IDEMPOTENCY_KEY_REUSED';

  constructor() {
    super(IdempotencyKeyReusedException.CODE, 'This Idempotency-Key was already used with another payload');
  }
}
