import { describe, expect, it } from 'vitest';

import { ColorValueObject } from './color/color.value-object.js';
import { InvalidColorException } from './color/invalid-color.exception.js';
import { DimensionsValueObject } from './dimensions/dimensions.value-object.js';
import { InvalidDimensionsException } from './dimensions/invalid-dimensions.exception.js';
import { EmailValueObject } from './email/email.value-object.js';
import { InvalidEmailException } from './email/invalid-email.exception.js';
import { FilenameValueObject } from './filename/filename.value-object.js';
import { InvalidFilenameException } from './filename/invalid-filename.exception.js';
import { HexValueObject } from './hex/hex.value-object.js';
import { InvalidHexException } from './hex/invalid-hex.exception.js';
import { InvalidIpException } from './ip/invalid-ip.exception.js';
import { IpValueObject } from './ip/ip.value-object.js';
import { InvalidLocaleException } from './locale/invalid-locale.exception.js';
import { LocaleValueObject } from './locale/locale.value-object.js';
import { InvalidMimeTypeException } from './mime-type/invalid-mime-type.exception.js';
import { MimeTypeValueObject } from './mime-type/mime-type.value-object.js';
import { InvalidNumericRangeException } from './numeric-range/invalid-numeric-range.exception.js';
import { NumericRangeValueObject } from './numeric-range/numeric-range.value-object.js';
import { InvalidPhoneException } from './phone/invalid-phone.exception.js';
import { PhoneValueObject } from './phone/phone.value-object.js';
import { InvalidSlugException } from './slug/invalid-slug.exception.js';
import { SlugValueObject } from './slug/slug.value-object.js';
import { InvalidTimezoneException } from './timezone/invalid-timezone.exception.js';
import { TimezoneValueObject } from './timezone/timezone.value-object.js';
import { InvalidUrlException } from './url/invalid-url.exception.js';
import { UrlValueObject } from './url/url.value-object.js';

describe('input of the wrong type, from a boundary without types', () => {
  it.each([
    [ColorValueObject, InvalidColorException],
    [DimensionsValueObject, InvalidDimensionsException],
    [EmailValueObject, InvalidEmailException],
    [FilenameValueObject, InvalidFilenameException],
    [HexValueObject, InvalidHexException],
    [IpValueObject, InvalidIpException],
    [LocaleValueObject, InvalidLocaleException],
    [MimeTypeValueObject, InvalidMimeTypeException],
    [NumericRangeValueObject, InvalidNumericRangeException],
    [PhoneValueObject, InvalidPhoneException],
    [SlugValueObject, InvalidSlugException],
    [TimezoneValueObject, InvalidTimezoneException],
    [UrlValueObject, InvalidUrlException],
  ])('%o throws its own exception', (valueObject, exception) => {
    const construct = valueObject as unknown as new (value: unknown) => unknown;

    for (const value of [42, true, {}, [], null, undefined]) {
      expect(() => new construct(value)).toThrow(exception);
    }
  });
});
