import { textOrEmpty } from '../text-or-empty.js';
import { ValueObject } from '../value-object.js';
import { InvalidUrlException } from './invalid-url.exception.js';

/**
 * Absolute `http` or `https` URL that `new URL()` accepts. Trimmed, then stored as written
 * ([ADR-0027](../../../../docs/decisions/0027-a-url-value-object-holds-a-valid-http-url.md)).
 */
export class UrlValueObject extends ValueObject<string> {
  private static readonly HTTP_SCHEME = /^https?:\/\//i;

  constructor(value: string) {
    // Input that is not a string becomes '' so validation fails with the empty-URL error instead of a TypeError.
    super(textOrEmpty(value).trim());
  }

  get value(): string {
    return this._value;
  }

  protected validate(): void {
    if (!this._value) throw new InvalidUrlException('URL cannot be empty');
    if (!UrlValueObject.HTTP_SCHEME.test(this._value)) {
      throw new InvalidUrlException('URL must start with http:// or https://');
    }
    // The parser drops line breaks and encodes spaces, so the value as written would not be a valid URL.
    if (/\s/.test(this._value) || !URL.canParse(this._value)) {
      throw new InvalidUrlException('value is not a well-formed URL');
    }
  }

  toPrimitives(): string {
    return this._value;
  }
}