export interface IDomainExceptionOptions {
  cause?: unknown;
}

/**
 * Base for every domain failure. Carries a stable machine-readable `code` and an optional `cause`.
 * Each subclass declares its code once as `static readonly CODE` and passes it as `TCode`, so callers
 * compare against `SomeException.CODE` and `error.code` is typed as that literal. The set of codes stays
 * open: every bounded context adds its own exceptions.
 */
export abstract class DomainException<TCode extends string = string> extends Error {
  readonly code: TCode;

  protected constructor(code: TCode, message: string, options: IDomainExceptionOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = new.target.name;
    this.code = code;
  }
}
