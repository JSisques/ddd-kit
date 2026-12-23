import { textOrEmpty } from '../text-or-empty.js';
import { ValueObject } from '../value-object.js';
import { InvalidIpException } from './invalid-ip.exception.js';

/**
 * IP address (IPv4, or IPv6 in any of its RFC 4291 text forms): trimmed before validation. IPv6 is stored
 * in the canonical form of RFC 5952, so two spellings of one address are equal.
 */
export class IpValueObject extends ValueObject<string> {
  // No leading zeros: some parsers read '010' as octal, so the same text would name two addresses.
  private static readonly IPV4_PATTERN = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?!$)|$)){4}$/;
  private static readonly IPV6_GROUP_PATTERN = /^[0-9a-fA-F]{1,4}$/;
  private static readonly IPV6_GROUPS = 8;

  constructor(value: string) {
    // Input that is not a string becomes '' so validation fails with the empty error instead of a TypeError.
    super(IpValueObject.normalize(textOrEmpty(value).trim()));
  }

  get value(): string {
    return this._value;
  }

  protected validate(): void {
    if (!this._value) throw new InvalidIpException('IP address cannot be empty');
    if (!IpValueObject.isValidIPv4(this._value) && !IpValueObject.isValidIPv6(this._value))
      throw new InvalidIpException('Invalid IP address format');
  }

  private static isValidIPv4(ip: string): boolean {
    return IpValueObject.IPV4_PATTERN.test(ip);
  }

  private static isValidIPv6(ip: string): boolean {
    return IpValueObject.parseIPv6(ip) !== null;
  }

  /** The eight groups of an IPv6 address as numbers, or `null` if it is not valid. */
  private static parseIPv6(ip: string): number[] | null {
    // A trailing IPv4 address (::ffff:192.168.1.1) takes the place of the last two groups.
    const tailStart = ip.lastIndexOf(':') + 1;
    const tail = ip.slice(tailStart);
    const address = IpValueObject.isValidIPv4(tail) ? ip.slice(0, tailStart) + IpValueObject.toGroups(tail) : ip;

    const parts = address.split('::').map((part) => (part === '' ? [] : part.split(':')));
    const [head = [], rest = []] = parts;
    if (![...head, ...rest].every((group) => IpValueObject.IPV6_GROUP_PATTERN.test(group))) return null;

    // '::' appears at most once and stands for at least one group.
    const missing = IpValueObject.IPV6_GROUPS - head.length - rest.length;
    if (parts.length > 2 || (parts.length === 1 ? missing !== 0 : missing < 1)) return null;
    return [...head, ...Array<string>(missing).fill('0'), ...rest].map((group) => parseInt(group, 16));
  }

  /** An IPv4 address as the two IPv6 groups that hold the same bits. */
  private static toGroups(ipv4: string): string {
    const [a = 0, b = 0, c = 0, d = 0] = ipv4.split('.').map(Number);
    return `${(a * 256 + b).toString(16)}:${(c * 256 + d).toString(16)}`;
  }

  /** RFC 5952: lowercase, no leading zeros, and '::' for the longest run of two or more zero groups. */
  private static normalize(ip: string): string {
    const groups = IpValueObject.parseIPv6(ip);
    if (groups === null) return ip;

    const text = groups.map((group) => group.toString(16)).join(':');
    // IPv4-mapped addresses (::ffff:0:0/96) keep the dotted form of their IPv4 address.
    if (text.startsWith('0:0:0:0:0:ffff:')) {
      const [high = 0, low = 0] = groups.slice(-2);
      return `::ffff:${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
    }

    // The first run wins when two are as long.
    const [longest = ''] = [...text.matchAll(/\b0(?::0)+\b/g)]
      .map(([run]) => run)
      .sort((a, b) => b.length - a.length);
    if (longest === '') return text;
    const start = text.search(new RegExp(`\\b${longest}\\b`));
    return `${text.slice(0, start).replace(/:$/, '')}::${text.slice(start + longest.length).replace(/^:/, '')}`;
  }

  toPrimitives(): string {
    return this._value;
  }
}