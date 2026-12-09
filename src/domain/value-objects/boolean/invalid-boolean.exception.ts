import { DomainException } from '../domain.exception.js';

export class InvalidBooleanException extends DomainException<typeof InvalidBooleanException.CODE> {
  static readonly CODE = 'INVALID_BOOLEAN';

  constructor(reason: string) {
    super(InvalidBooleanException.CODE, `Invalid boolean: ${reason}`);
  }
}
