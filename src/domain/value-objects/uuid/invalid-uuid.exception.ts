import { DomainException } from '../domain.exception.js';

export class InvalidUuidException extends DomainException {
  constructor(reason: string) {
    super('INVALID_UUID', `Invalid UUID: ${reason}`);
  }
}
