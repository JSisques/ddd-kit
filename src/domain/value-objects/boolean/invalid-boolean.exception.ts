import { DomainException } from '../domain.exception.js';

export class InvalidBooleanException extends DomainException {
  constructor(reason: string) {
    super('INVALID_BOOLEAN', `Invalid boolean: ${reason}`);
  }
}
