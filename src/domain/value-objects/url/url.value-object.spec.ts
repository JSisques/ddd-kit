import { describe, expect, it } from 'vitest';

import { UrlValueObject } from './url.value-object.js';
import { InvalidUrlException } from './invalid-url.exception.js';

describe('UrlValueObject', () => {
  it('accepts a valid http URL', () => {
    const vo = new UrlValueObject('http://example.com');

    expect(vo.value).toBe('http://example.com');
    expect(vo.toPrimitives()).toBe('http://example.com');
  });

  it('accepts a valid https URL with path and query', () => {
    expect(new UrlValueObject('https://example.com/path?q=1').value).toBe('https://example.com/path?q=1');
  });

  it.each([
    ['an uppercase scheme and host, kept as written', 'HTTP://EXAMPLE.COM', 'HTTP://EXAMPLE.COM'],
    ['spaces and line breaks around the URL, trimmed', ' https://example.com\n', 'https://example.com'],
    ['a port, credentials, query and fragment', 'https://u:p@x.com:8080/a?b=c#d', 'https://u:p@x.com:8080/a?b=c#d'],
    ['a host that is an IPv6 address', 'http://[::1]/', 'http://[::1]/'],
    ['a percent-encoded space', 'https://x.com/a%20b', 'https://x.com/a%20b'],
  ])('accepts %s', (_label, value, expected) => {
    expect(new UrlValueObject(value).value).toBe(expected);
    expect(URL.canParse(new UrlValueObject(value).value)).toBe(true);
  });

  it.each([
    ['only the start of a scheme', 'http'],
    ['a word that starts with http', 'httpfoo'],
    ['a scheme without a host', 'http://'],
    ['a scheme without slashes', 'https:example.com'],
    ['a space in the host', 'https://a b'],
    ['a space in the path', 'https://x.com/a b'],
    ['a line break inside', 'https://x.com/a\nb'],
    ['a port out of range', 'https://x.com:99999'],
    ['only spaces', '  '],
    ['a value that is not a string', 42 as unknown as string],
    ['an empty string', ''],
    ['a URL with another scheme', 'ftp://example.com'],
    ['a bare host without scheme', 'example.com'],
  ])('rejects %s', (_label, value) => {
    expect(() => new UrlValueObject(value)).toThrow(InvalidUrlException);
  });

  it('throws an exception with a code', () => {
    expect(() => new UrlValueObject('')).toThrow(expect.objectContaining({ code: InvalidUrlException.CODE }));
  });

  it('reports the failure reason in the message', () => {
    expect(() => new UrlValueObject('')).toThrow('Invalid URL: URL cannot be empty');
    expect(() => new UrlValueObject('ftp://example.com')).toThrow('Invalid URL: URL must start with http:// or https://');
    expect(() => new UrlValueObject('http://')).toThrow('Invalid URL: value is not a well-formed URL');
  });

  it('is equal to another instance with the same URL', () => {
    const a = new UrlValueObject('http://example.com');

    expect(a.equals(new UrlValueObject('http://example.com'))).toBe(true);
    expect(a.equals(new UrlValueObject('http://other.com'))).toBe(false);
  });
});