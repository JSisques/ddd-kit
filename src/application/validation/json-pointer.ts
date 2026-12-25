/**
 * RFC 6901 escaping (`~` and `/`), then percent-encoding for the URI fragment form. A lone surrogate,
 * which a JSON key can carry and `encodeURIComponent` refuses, becomes U+FFFD.
 */
const pointerToken = (key: PropertyKey): string =>
  encodeURIComponent(String(key).toWellFormed().replaceAll('~', '~0').replaceAll('/', '~1'));

/** A JSON Pointer as a URI fragment: `#/items/0/sku`, or `#` for an empty path. */
export const toPointer = (path: readonly PropertyKey[]): string => ['#', ...path.map(pointerToken)].join('/');
