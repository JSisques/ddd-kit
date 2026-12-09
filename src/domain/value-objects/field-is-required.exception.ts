import { DomainException } from './domain.exception.js';

export class FieldIsRequiredException extends DomainException<typeof FieldIsRequiredException.CODE> {
  static readonly CODE = 'FIELD_IS_REQUIRED';

  readonly field: string;

  constructor(field: string) {
    super(FieldIsRequiredException.CODE, `Field is required: ${field}`);
    this.field = field;
  }
}
