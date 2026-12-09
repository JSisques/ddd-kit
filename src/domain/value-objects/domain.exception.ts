export interface IDomainExceptionOptions {
  cause?: unknown;
}

/** Base for every domain failure. Carries a stable machine-readable `code` and an optional `cause`. */
export abstract class DomainException extends Error {
  readonly code: string;

  protected constructor(code: string, message: string, options: IDomainExceptionOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = new.target.name;
    this.code = code;
  }
}
