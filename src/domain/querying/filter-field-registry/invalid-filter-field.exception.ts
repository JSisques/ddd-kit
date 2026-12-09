import { DomainException } from '../../value-objects/domain.exception.js';

export class InvalidFilterFieldException extends DomainException<typeof InvalidFilterFieldException.CODE> {
  static readonly CODE = 'INVALID_FILTER_FIELD';

  constructor(reason: string) {
    super(InvalidFilterFieldException.CODE, `Invalid filter field: ${reason}`);
  }
}
