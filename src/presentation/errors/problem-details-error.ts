import { isErrorStatus } from './is-error-status.js';
import { UNKNOWN_ERROR_CODE } from './unknown-error-code.constants.js';

/** One problem of an invalid request, as `transport` writes it in the `errors` member. */
export interface IProblemIssue {
  readonly detail: string;
  readonly pointer?: string;
  readonly parameter?: string;
  /** Which rule failed, to translate the problem. Missing when the server does not say. */
  readonly code?: string;
}

type Body = Readonly<Record<string, unknown>>;

const isBody = (value: unknown): value is Body => typeof value === 'object' && value !== null;

const text = (body: Body, key: string): string | undefined => {
  const value = body[key];
  return typeof value === 'string' ? value : undefined;
};

const readIssues = (value: unknown): IProblemIssue[] =>
  (Array.isArray(value) ? value : []).flatMap((entry: unknown): IProblemIssue[] => {
    if (!isBody(entry)) return [];
    const detail = text(entry, 'detail');
    if (detail === undefined) return [];
    const pointer = text(entry, 'pointer');
    const parameter = text(entry, 'parameter');
    const code = text(entry, 'code');
    return [
      {
        detail,
        ...(pointer === undefined ? {} : { pointer }),
        ...(parameter === undefined ? {} : { parameter }),
        ...(code === undefined ? {} : { code }),
      },
    ];
  });

/** A token with a bad percent escape stays as it came, so reading a body never fails. */
const decodeToken = (token: string): string => {
  try {
    return decodeURIComponent(token);
  } catch {
    return token;
  }
};

/** `#/items/0/sku` becomes `items.0.sku`; `#` (the whole body) becomes the empty string. */
const fieldOfPointer = (pointer: string): string =>
  pointer
    .replace(/^#/, '')
    .split('/')
    .slice(1)
    .map((token) => decodeToken(token).replaceAll('~1', '/').replaceAll('~0', '~'))
    .join('.');

/**
 * An error response from a backend that answers RFC 9457 problem details, as `transport` does.
 * `fieldErrors` groups the problems of an invalid request by field (dotted path, or query parameter
 * name) to show them next to form inputs; `formErrors` holds those about the whole request.
 * `fieldIssues` and `formIssues` group them the same way, in the same order, but keep the whole problem, so
 * a client can translate it by its `code` and fall back to its `detail`.
 */
export class ProblemDetailsError extends Error {
  readonly type: string;
  readonly title: string;
  readonly status: number;
  readonly detail: string;
  readonly instance: string | undefined;
  readonly code: string;
  readonly issues: readonly IProblemIssue[];
  readonly fieldErrors: Readonly<Record<string, readonly string[]>>;
  readonly formErrors: readonly string[];
  readonly fieldIssues: Readonly<Record<string, readonly IProblemIssue[]>>;
  readonly formIssues: readonly IProblemIssue[];

  constructor(problem: {
    type: string;
    title: string;
    status: number;
    detail: string;
    instance?: string | undefined;
    code: string;
    issues?: readonly IProblemIssue[];
  }) {
    super(problem.detail);
    this.name = 'ProblemDetailsError';
    this.type = problem.type;
    this.title = problem.title;
    this.status = problem.status;
    this.detail = problem.detail;
    this.instance = problem.instance;
    this.code = problem.code;
    this.issues = Object.freeze([...(problem.issues ?? [])]);
    // No prototype: a field may be called `constructor`, `toString` or `__proto__`.
    const fieldErrors = Object.create(null) as Record<string, string[]>;
    const formErrors: string[] = [];
    const fieldIssues = Object.create(null) as Record<string, IProblemIssue[]>;
    const formIssues: IProblemIssue[] = [];
    for (const issue of this.issues) {
      const field = issue.parameter ?? (issue.pointer === undefined ? '' : fieldOfPointer(issue.pointer));
      if (field === '') {
        formErrors.push(issue.detail);
        formIssues.push(issue);
      } else {
        (fieldErrors[field] ??= []).push(issue.detail);
        (fieldIssues[field] ??= []).push(issue);
      }
    }
    this.fieldErrors = Object.freeze(fieldErrors);
    this.formErrors = Object.freeze(formErrors);
    this.fieldIssues = Object.freeze(fieldIssues);
    this.formIssues = Object.freeze(formIssues);
  }
}

/**
 * Reads the parsed JSON body of an error response. A body with a string `code` is read as problem
 * details, and its `status` counts only when it is an integer in 400-599; otherwise the response status
 * is used. Anything else becomes `UNKNOWN_ERROR` with the response status, so callers always get a
 * `ProblemDetailsError`.
 */
export function toProblemDetailsError(body: unknown, responseStatus: number): ProblemDetailsError {
  const code = isBody(body) ? text(body, 'code') : undefined;
  if (!isBody(body) || code === undefined) {
    return new ProblemDetailsError({
      type: 'about:blank',
      title: 'Unexpected response',
      status: responseStatus,
      detail: 'The server answered with an unexpected response.',
      code: UNKNOWN_ERROR_CODE,
    });
  }
  const title = text(body, 'title') ?? 'Error';
  return new ProblemDetailsError({
    type: text(body, 'type') ?? 'about:blank',
    title,
    status: isErrorStatus(body.status) ? body.status : responseStatus,
    detail: text(body, 'detail') ?? title,
    instance: text(body, 'instance'),
    code,
    issues: readIssues(body.errors),
  });
}
