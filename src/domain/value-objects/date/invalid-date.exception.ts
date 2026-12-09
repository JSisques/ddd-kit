import { DomainException } from '../domain.exception.js';

export class InvalidDateException extends DomainException {
  constructor(reason: string) {
    super('INVALID_DATE', `Invalid date: ${reason}`);
  }
}
