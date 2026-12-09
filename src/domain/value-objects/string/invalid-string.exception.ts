import { DomainException } from '../domain.exception.js';

export class InvalidStringException extends DomainException<typeof InvalidStringException.CODE> {
  static readonly CODE = 'INVALID_STRING';

  constructor(reason: string) {
    super(InvalidStringException.CODE, `Invalid string: ${reason}`);
  }
}
