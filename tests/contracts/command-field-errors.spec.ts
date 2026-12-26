import { describe, expect, it } from 'vitest';

import { Command, convertFields, convertItems } from '../../src/application/index.js';
import { InvalidStringException, StringValueObject } from '../../src/domain/index.js';
import { toProblemDetailsError, toProblemDetailsErrorFromGraphQL, toProblemDetailsErrorFromTRPC } from '../../src/presentation/index.js';
import { toGraphQLError } from '../../src/transport/graphql/index.js';
import { ErrorStatusRegistry, toProblemDetails } from '../../src/transport/index.js';
import { toMcpErrorResult } from '../../src/transport/mcp/mcp-error.js';
import { toTRPCError, trpcErrorFormatter } from '../../src/transport/trpc/index.js';

class NoteText extends StringValueObject {
  constructor(value: string) {
    super(value, { minLength: 1 });
  }
}

interface INoteCreateInput {
  title: string;
  tags: string[];
}

class NoteCreateCommand extends Command {
  readonly title: NoteText;
  readonly tags: readonly NoteText[];

  constructor(input: INoteCreateInput) {
    super();
    const fields = convertFields(input, {
      title: (title) => new NoteText(title),
      tags: (tags) => convertItems(tags, (tag) => new NoteText(tag)),
    });
    this.title = fields.title;
    this.tags = fields.tags;
  }
}

// application throws, transport writes and presentation reads: the field a value object rejected has to
// survive the whole way, on every edge.
describe('Command field errors contract', () => {
  const registry = new ErrorStatusRegistry();
  const detail = 'Invalid string: length must be at least 1';
  const errors = [
    { pointer: '#/title', detail, code: 'INVALID_STRING' },
    { pointer: '#/tags/1', detail, code: 'INVALID_STRING' },
  ];
  const fieldErrors = { title: [detail], 'tags.1': [detail] };
  const thrownBy = (work: () => unknown): unknown => {
    try {
      work();
    } catch (error) {
      return error;
    }
    return undefined;
  };
  const thrown = thrownBy(() => new NoteCreateCommand({ title: '', tags: ['a', ''] }));

  it('tells a REST client every wrong field', () => {
    const problem = toProblemDetails(thrown, { registry, instance: '/notes' });

    expect(problem).toEqual({
      type: 'about:blank',
      title: 'Bad Request',
      status: 400,
      detail: 'The request is not valid: 2 problems',
      instance: '/notes',
      code: 'INVALID_REQUEST',
      errors,
    });
    expect(toProblemDetailsError(JSON.parse(JSON.stringify(problem)), 400).fieldErrors).toEqual(fieldErrors);
  });

  it('tells a GraphQL client every wrong field', () => {
    const error = toGraphQLError(thrown, registry);

    expect(error.extensions).toEqual({ code: 'INVALID_REQUEST', status: 400, errors });
    const body: unknown = JSON.parse(JSON.stringify({ errors: [error] }));
    expect(toProblemDetailsErrorFromGraphQL(body, 200).fieldErrors).toEqual(fieldErrors);
  });

  it('tells a tRPC client every wrong field', () => {
    const error = toTRPCError(thrown, registry);
    const shape = trpcErrorFormatter(registry)({
      error,
      shape: { message: error.message, code: -32600, data: { code: error.code, httpStatus: 400 } },
    });

    expect(shape).toEqual({
      message: 'The request is not valid: 2 problems',
      code: -32600,
      data: { code: 'BAD_REQUEST', httpStatus: 400, problem: { code: 'INVALID_REQUEST', status: 400, errors } },
    });
    const body: unknown = JSON.parse(JSON.stringify({ error: shape }));
    expect(toProblemDetailsErrorFromTRPC(body, 400).fieldErrors).toEqual(fieldErrors);
  });

  it('tells an MCP client every wrong field', () => {
    const message = 'The request is not valid: 2 problems';

    expect(toMcpErrorResult(thrown, registry)).toEqual({
      isError: true,
      content: [{ type: 'text', text: JSON.stringify({ code: 'INVALID_REQUEST', status: 400, message, errors }) }],
    });
  });

  it('keeps the answer of an exception thrown outside the conversion', () => {
    expect(toProblemDetails(new InvalidStringException('x'), { registry })).toEqual({
      type: 'about:blank',
      title: 'Bad Request',
      status: 400,
      detail: 'Invalid string: x',
      code: 'INVALID_STRING',
    });
  });
});
