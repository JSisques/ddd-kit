import type { ILogger, LogLevel } from '../../application/observability/logger.js';

/**
 * JSON of the fields of an entry. Differs from a plain `JSON.stringify` where that one throws or
 * loses data: a bigint is written as text, a circular reference as `[Circular]` and an `Error` with
 * its name, message, stack and own fields. Fields that still cannot be read, such as those with a
 * getter that throws, become `[unserializable fields]`.
 */
function serializeFields(fields: Readonly<Record<string, unknown>>): string {
  // Path from the root to the value being visited. `written` differs from `source` for an error.
  const path: { readonly source: unknown; readonly written: unknown }[] = [];
  try {
    return JSON.stringify(fields, function (this: unknown, _key, value: unknown) {
      if (typeof value === 'bigint') return value.toString();
      if (typeof value !== 'object' || value === null) return value;
      while (path.length > 0 && path.at(-1)?.written !== this) path.pop();
      if (path.some(({ source }) => source === value)) return '[Circular]';
      const written =
        value instanceof Error ? { ...value, name: value.name, message: value.message, stack: value.stack } : value;
      path.push({ source: value, written });
      return written;
    });
  } catch {
    return '[unserializable fields]';
  }
}

/**
 * Console {@link ILogger} for the kit itself: the only logger that ships with it, in the same
 * spirit as the other minimal adapters — one process, no dependency, no buffering
 * ([ADR-0018](../../../docs/decisions/0018-observability-goes-through-logger-and-metrics-ports.md)).
 * Each entry is one line — `level message` followed by the fields as JSON — written to the
 * `console` method that matches the level. Logging never throws, whatever the fields hold. An application that wants winston, pino or anything
 * else connects it as another adapter of the application; the kit never depends on a logger.
 */
export class ConsoleLogger implements ILogger {
  log(level: LogLevel, message: string, fields?: Readonly<Record<string, unknown>>): void {
    const suffix = fields !== undefined && Object.keys(fields).length > 0 ? ` ${serializeFields(fields)}` : '';
    const line = `${level} ${message}${suffix}`;
    if (level === 'error') console.error(line);
    else if (level === 'warn') console.warn(line);
    else if (level === 'debug') console.debug(line);
    else console.log(line);
  }
}