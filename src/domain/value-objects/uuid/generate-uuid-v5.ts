import { v5 } from 'uuid';

import { UuidValueObject } from './uuid.value-object.js';

/**
 * The same UUID (RFC 9562 v5) for the same namespace and name. Works in Node and in the browser.
 * It is not for secrets: whoever knows the namespace and the name can calculate the id.
 */
export function generateUuidV5(name: string, namespace: string): string {
  return v5(name, new UuidValueObject(namespace).value);
}
