import { describe, expect, expectTypeOf, it } from 'vitest';

import { DomainException } from '../../domain/value-objects/domain.exception.js';
import { EmailValueObject } from '../../domain/value-objects/email/email.value-object.js';
import { StringValueObject } from '../../domain/value-objects/string/string.value-object.js';
import { ApplicationException } from '../exceptions/application.exception.js';
import { InvalidRequestException } from '../exceptions/invalid-request.exception.js';
import { convertFields, convertItems } from './convert-fields.js';

class NoteTitle extends StringValueObject {
  constructor(value: string) {
    super(value, { minLength: 1 });
  }
}

const TOO_SHORT = { code: 'INVALID_STRING', detail: 'Invalid string: length must be at least 1' };

const issuesOf = (work: () => unknown): unknown => {
  try {
    work();
  } catch (error) {
    if (error instanceof InvalidRequestException) return error.issues;
    throw error;
  }
  return undefined;
};

describe('convertFields', () => {
  it('returns each converted field with its type', () => {
    const fields = convertFields(
      { title: 'Shopping', email: 'ada@example.com', pinned: true },
      { title: (value) => new NoteTitle(value), email: (value) => new EmailValueObject(value) },
    );

    expectTypeOf(fields).toEqualTypeOf<{ title: NoteTitle; email: EmailValueObject }>();
    expect(Object.keys(fields)).toEqual(['title', 'email']);
    expect(fields.title.value).toBe('Shopping');
    expect(fields.email.value).toBe('ada@example.com');
  });

  it('reports every rejected field, with its pointer, detail and code', () => {
    const input = { title: '', slug: 'ok', content: '' };
    const toTitle = (value: string) => new NoteTitle(value);

    expect(issuesOf(() => convertFields(input, { title: toTitle, slug: toTitle, content: toTitle }))).toEqual([
      { pointer: '#/title', ...TOO_SHORT },
      { pointer: '#/content', ...TOO_SHORT },
    ]);
  });

  it('points to a nested field and to the items of a list', () => {
    const input = { title: '', author: { name: '' }, tags: ['a', '', ''], lines: [{ sku: 'x' }, { sku: '' }] };

    expect(
      issuesOf(() =>
        convertFields(input, {
          title: (value) => new NoteTitle(value),
          author: (author) => convertFields(author, { name: (value) => new NoteTitle(value) }),
          tags: (tags) => convertItems(tags, (tag) => new NoteTitle(tag)),
          lines: (lines) => convertItems(lines, (line) => convertFields(line, { sku: (value) => new NoteTitle(value) })),
        }),
      ),
    ).toEqual([
      { pointer: '#/title', ...TOO_SHORT },
      { pointer: '#/author/name', ...TOO_SHORT },
      { pointer: '#/tags/1', ...TOO_SHORT },
      { pointer: '#/tags/2', ...TOO_SHORT },
      { pointer: '#/lines/1/sku', ...TOO_SHORT },
    ]);
  });

  it('escapes the name of the field, as validateInput does', () => {
    expect(issuesOf(() => convertFields({ 'a/b~c d': '' }, { 'a/b~c d': (value) => new NoteTitle(value) }))).toEqual([
      { pointer: '#/a~1b~0c%20d', ...TOO_SHORT },
    ]);
  });

  it('gives undefined to the function of an optional field that is not there', () => {
    const input: { summary?: string } = {};
    const fields = convertFields(input, {
      summary: (value) => (value === undefined ? undefined : new NoteTitle(value)),
    });

    expectTypeOf(fields.summary).toEqualTypeOf<NoteTitle | undefined>();
    expect(fields).toEqual({ summary: undefined });
  });

  it('does not compile with a field the input does not have', () => {
    // @ts-expect-error `titel` is not a field of the input
    convertFields({ title: 'a' }, { titel: () => 1 });
  });

  it('does not catch an error that is not a DomainException', () => {
    class NotFound extends ApplicationException {
      constructor() {
        super('NOT_FOUND', 'Not found');
      }
    }

    for (const thrown of [new TypeError('a bug'), new NotFound()]) {
      const bug = (): never => {
        throw thrown;
      };
      // The first field is wrong too: the bug still wins over the problems already found.
      expect(() => convertFields({ title: '', content: '' }, { title: (v) => new NoteTitle(v), content: bug })).toThrow(
        thrown,
      );
      expect(() => convertItems([1], bug)).toThrow(thrown);
    }
  });
});

describe('convertItems', () => {
  it('returns the converted items in order', () => {
    const tags = convertItems(['a', 'b'], (tag) => new NoteTitle(tag));

    expectTypeOf(tags).toEqualTypeOf<NoteTitle[]>();
    expect(tags.map((tag) => tag.value)).toEqual(['a', 'b']);
  });

  it('keeps the code of an exception of the application', () => {
    class ReservedTag extends DomainException {
      constructor() {
        super('RESERVED_TAG', 'The tag is reserved');
      }
    }

    expect(
      issuesOf(() =>
        convertItems(['admin'], () => {
          throw new ReservedTag();
        }),
      ),
    ).toEqual([{ pointer: '#/0', code: 'RESERVED_TAG', detail: 'The tag is reserved' }]);
  });
});
