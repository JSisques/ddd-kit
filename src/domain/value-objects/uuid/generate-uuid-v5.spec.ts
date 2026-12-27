import { describe, expect, it } from 'vitest';

import { generateUuidV5 } from '../../index.js';
import { InvalidUuidException } from './invalid-uuid.exception.js';
import { UuidValueObject } from './uuid.value-object.js';

const DNS_NAMESPACE = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';
const URL_NAMESPACE = '6ba7b811-9dad-11d1-80b4-00c04fd430c8';

describe('generateUuidV5', () => {
  it('returns the id of the example of RFC 9562, appendix A.4', () => {
    expect(generateUuidV5('www.example.com', DNS_NAMESPACE)).toBe('2ed6657d-e927-568b-95e1-2665a8aea6a2');
  });

  it('returns the same id for the same namespace and name', () => {
    const name = 'repeat:heartbeat:1767225600000';

    expect(generateUuidV5(name, DNS_NAMESPACE)).toBe(generateUuidV5(name, DNS_NAMESPACE));
  });

  it('returns another id when the name or the namespace changes', () => {
    const id = generateUuidV5('a', DNS_NAMESPACE);

    expect(generateUuidV5('b', DNS_NAMESPACE)).not.toBe(id);
    expect(generateUuidV5('a', URL_NAMESPACE)).not.toBe(id);
  });

  it('returns a valid version 5 UUID', () => {
    const id = generateUuidV5('a', DNS_NAMESPACE);

    expect(new UuidValueObject(id).value).toBe(id);
    expect(new UuidValueObject(id, { version: 5 }).value).toBe(id);
  });

  it.each([
    ['a malformed UUID', 'jobs'],
    ['an empty string', ''],
    ['a missing value', undefined as unknown as string],
  ])('rejects a namespace that is %s', (_label, namespace) => {
    expect(() => generateUuidV5('a', namespace)).toThrow(InvalidUuidException);
  });
});
