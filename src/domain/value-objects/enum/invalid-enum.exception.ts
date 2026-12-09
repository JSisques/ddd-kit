import { DomainException } from '../domain.exception.js';

export class InvalidEnumException extends DomainException<typeof InvalidEnumException.CODE> {
  static readonly CODE = 'INVALID_ENUM';

  constructor(reason: string) {
    super(InvalidEnumException.CODE, `Invalid enum: ${reason}`);
  }
}
