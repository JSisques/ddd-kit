import { DomainException } from '../domain.exception.js';

export class InvalidDateException extends DomainException<typeof InvalidDateException.CODE> {
  static readonly CODE = 'INVALID_DATE';

  constructor(reason: string) {
    super(InvalidDateException.CODE, `Invalid date: ${reason}`);
  }
}
