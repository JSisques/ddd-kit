import { DomainException } from '../domain.exception.js';

export class InvalidUuidException extends DomainException<typeof InvalidUuidException.CODE> {
  static readonly CODE = 'INVALID_UUID';

  constructor(reason: string) {
    super(InvalidUuidException.CODE, `Invalid UUID: ${reason}`);
  }
}
