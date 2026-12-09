import { DomainException } from '../domain.exception.js';

export class InvalidNumberException extends DomainException {
  constructor(reason: string) {
    super('INVALID_NUMBER', `Invalid number: ${reason}`);
  }
}
