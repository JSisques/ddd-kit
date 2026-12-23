import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ILogger } from '../../application/observability/logger.js';
import { ConsoleLogger } from './console-logger.js';

// Compile-time conformance: the console logger implements its port.
const conformanceLogger: ILogger = new ConsoleLogger();

describe('ConsoleLogger', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('implements the ILogger port', () => {
    expect(conformanceLogger).toBeDefined();
  });

  it('writes an info entry to console.log as level, message and the fields as JSON', () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});

    new ConsoleLogger().log('info', 'PlaceOrder success', { correlationId: 'corr-1', outcome: 'success' });

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]).toEqual(['info PlaceOrder success {"correlationId":"corr-1","outcome":"success"}']);
  });

  it('writes a debug entry to console.debug only', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => {});

    new ConsoleLogger().log('debug', 'cache miss', { key: 'plant-1' });

    expect(log).not.toHaveBeenCalled();
    expect(debug).toHaveBeenCalledTimes(1);
    expect(debug.mock.calls[0]).toEqual(['debug cache miss {"key":"plant-1"}']);
  });

  it('writes a warn entry to console.warn only', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});

    new ConsoleLogger().log('warn', 'retrying', { attempt: 2 });

    expect(log).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]).toEqual(['warn retrying {"attempt":2}']);
  });

  it('writes an error entry to console.error only', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    new ConsoleLogger().log('error', 'PlaceOrder error', { correlationId: 'corr-1' });

    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0]).toEqual(['error PlaceOrder error {"correlationId":"corr-1"}']);
  });

  it('writes the message alone when there are no fields', () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});

    new ConsoleLogger().log('info', 'plain message');

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]).toEqual(['info plain message']);
  });

  it('writes the message alone when the fields are an empty object', () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});

    new ConsoleLogger().log('info', 'plain message', {});

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]).toEqual(['info plain message']);
  });

  /** The fields of the single entry written to `console.log`, as text. */
  function loggedFields(fields: Readonly<Record<string, unknown>>): string {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    new ConsoleLogger().log('info', 'entry', fields);
    expect(spy).toHaveBeenCalledTimes(1);
    return String(spy.mock.calls[0]?.[0]).slice('info entry '.length);
  }

  it('writes an error with its name, message, stack and own fields, at any depth', () => {
    const error = Object.assign(new TypeError('boom'), { code: 'E_BOOM' });

    expect(JSON.parse(loggedFields({ error, nested: [{ error }] }))).toEqual({
      error: { name: 'TypeError', message: 'boom', stack: error.stack, code: 'E_BOOM' },
      nested: [{ error: { name: 'TypeError', message: 'boom', stack: error.stack, code: 'E_BOOM' } }],
    });
  });

  it('writes a bigint as its decimal text', () => {
    expect(loggedFields({ total: 12345678901234567890n })).toBe('{"total":"12345678901234567890"}');
  });

  it('writes [Circular] for a reference to an object that contains it, and repeated siblings in full', () => {
    const sibling = { id: 1 };
    const parent: Record<string, unknown> = { first: sibling, second: sibling };
    parent['self'] = parent;
    const error = Object.assign(new Error('boom'), { parent });
    parent['error'] = error;

    expect(JSON.parse(loggedFields({ parent }))).toEqual({
      parent: {
        first: { id: 1 },
        second: { id: 1 },
        self: '[Circular]',
        error: { name: 'Error', message: 'boom', stack: error.stack, parent: '[Circular]' },
      },
    });
  });

  it('writes the message when the fields cannot be read', () => {
    const fields = {
      get broken(): string {
        throw new Error('getter failed');
      },
    };

    expect(loggedFields(fields)).toBe('[unserializable fields]');
  });
});
