import { DomainException } from '../domain.exception.js';

export class InvalidNumberException extends DomainException<typeof InvalidNumberException.CODE> {
  static readonly CODE = 'INVALID_NUMBER';

  constructor(reason: string) {
    super(InvalidNumberException.CODE, `Invalid number: ${reason}`);
  }
}
