import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import { ErrorCode, McpError } from '@modelcontextprotocol/sdk/types.js';
import { afterEach, describe, expect, it } from 'vitest';

import { Command } from '../../application/commands/command.js';
import type { ICommandBus } from '../../application/commands/command-bus.js';
import type { CommandResult } from '../../application/commands/command.js';
import type { QueryResult } from '../../application/queries/query.js';
import type { Query } from '../../application/queries/query.js';
import type { IQueryBus } from '../../application/queries/query-bus.js';
import { ApplicationException } from '../../application/exceptions/application.exception.js';
import type { IExecutionContext } from '../../application/execution-context/execution-context.js';
import { InvalidEmailException } from '../../domain/value-objects/email/invalid-email.exception.js';
import { UnauthenticatedException } from '../auth/unauthenticated.exception.js';
import { ErrorStatusRegistry } from '../errors/error-status-registry.js';
import { registerMcpTools } from './server-bridge.js';
import { McpToolRegistry } from './tool-registry.js';

class PlaceOrder extends Command<string> {
  constructor(readonly sku: string) {
    super();
  }
}

/** Command bus stub: records every dispatched command and answers with `result`. */
class StubCommandBus implements ICommandBus {
  readonly dispatched: Command<unknown>[] = [];
  readonly contexts: (IExecutionContext | undefined)[] = [];

  constructor(private readonly result: unknown = undefined) {}

  dispatch<TCommand extends Command<unknown>>(
    command: TCommand,
    context?: IExecutionContext,
  ): Promise<CommandResult<TCommand>> {
    this.dispatched.push(command);
    this.contexts.push(context);
    return Promise.resolve(this.result as CommandResult<TCommand>);
  }
}

/** Command bus whose handler always fails with `error`. */
class FailingCommandBus implements ICommandBus {
  constructor(private readonly error: unknown) {}

  async dispatch<TCommand extends Command<unknown>>(): Promise<CommandResult<TCommand>> {
    await Promise.resolve();
    throw this.error;
  }
}

class OutOfStockException extends ApplicationException<typeof OutOfStockException.CODE> {
  static readonly CODE = 'OUT_OF_STOCK';

  constructor() {
    super(OutOfStockException.CODE, 'Out of stock: book');
  }
}

/** Query bus stub that records every asked query; the bridge tests never ask one. */
class StubQueryBus implements IQueryBus {
  readonly asked: Query<unknown>[] = [];

  ask<TQuery extends Query<unknown>>(query: TQuery): Promise<QueryResult<TQuery>> {
    this.asked.push(query);
    return Promise.resolve(undefined as QueryResult<TQuery>);
  }
}

const openServers: Array<{ close(): Promise<void> }> = [];

afterEach(async () => {
  await Promise.all(openServers.splice(0).map((server) => server.close()));
});

async function connectPair(
  registry: McpToolRegistry,
  statuses?: ErrorStatusRegistry,
  createContext?: Parameters<typeof registerMcpTools>[3],
  authInfo?: AuthInfo,
  onError?: Parameters<typeof registerMcpTools>[4],
): Promise<Client> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  // What the SDK's auth layer does on an HTTP transport: hand the verified token along with each message.
  const send = clientTransport.send.bind(clientTransport);
  clientTransport.send = (message, options) => send(message, { ...options, ...(authInfo && { authInfo }) });
  const server = new Server({ name: 'kit-test', version: '0.0.0' }, { capabilities: { tools: {} } });
  registerMcpTools(registry, server, statuses, createContext, onError);
  openServers.push(server);
  const client = new Client({ name: 'kit-test-client', version: '0.0.0' });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  return client;
}

describe('registerMcpTools', () => {
  it('advertises the registered tools with their name and description', async () => {
    const registry = new McpToolRegistry(new StubCommandBus(), new StubQueryBus());
    registry.register<string>({
      name: 'place-order',
      description: 'Places an order',
      createMessage: (input) => new PlaceOrder((input as { sku: string }).sku),
    });

    const client = await connectPair(registry);

    const tools = await client.listTools();
    expect(tools.tools.map((tool) => ({ name: tool.name, description: tool.description }))).toEqual([
      { name: 'place-order', description: 'Places an order' },
    ]);
  });

  it('sends the input schema of a tool, and any object for a tool without one', async () => {
    const inputSchema = {
      type: 'object' as const,
      properties: { sku: { type: 'string', description: 'Stock keeping unit' } },
      required: ['sku'],
      additionalProperties: false,
    };
    const registry = new McpToolRegistry(new StubCommandBus(), new StubQueryBus());
    registry.register<string>({
      name: 'place-order',
      description: 'Places an order',
      inputSchema,
      createMessage: () => new PlaceOrder('book'),
    });
    registry.register<string>({
      name: 'cancel-order',
      description: 'Cancels an order',
      createMessage: () => new PlaceOrder('book'),
    });

    const client = await connectPair(registry);

    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.inputSchema)).toStrictEqual([inputSchema, { type: 'object' }]);
  });

  it('routes a tools/call through the registry to the command bus and returns the serialized result', async () => {
    const commandBus = new StubCommandBus('order-1');
    const registry = new McpToolRegistry(commandBus, new StubQueryBus());
    registry.register<string>({
      name: 'place-order',
      description: 'Places an order',
      createMessage: (input) => new PlaceOrder((input as { sku: string }).sku),
    });

    const client = await connectPair(registry);

    const result = await client.callTool({ name: 'place-order', arguments: { sku: 'book' } });

    expect(result.content).toEqual([expect.objectContaining({ type: 'text', text: JSON.stringify('order-1') })]);
    expect(commandBus.dispatched).toHaveLength(1);
    expect(commandBus.dispatched[0]).toBeInstanceOf(PlaceOrder);
    expect(commandBus.dispatched[0]).toMatchObject({ sku: 'book' });
  });

  it('answers a void command with null text content and dispatches it exactly once', async () => {
    class DoNothing extends Command {}
    const commandBus = new StubCommandBus();
    const registry = new McpToolRegistry(commandBus, new StubQueryBus());
    registry.register({
      name: 'do-nothing',
      description: 'Does nothing',
      createMessage: () => new DoNothing(),
    });

    const client = await connectPair(registry);

    const result = await client.callTool({ name: 'do-nothing', arguments: {} });

    expect(result.content).toEqual([{ type: 'text', text: 'null' }]);
    expect(commandBus.dispatched).toHaveLength(1);
  });

  it('passes an empty input to the tool when the call carries no arguments', async () => {
    let seenInput: unknown;
    const registry = new McpToolRegistry(new StubCommandBus('order-1'), new StubQueryBus());
    registry.register<string>({
      name: 'place-order',
      description: 'Places an order',
      createMessage: (input) => {
        seenInput = input;
        return new PlaceOrder('book');
      },
    });

    const client = await connectPair(registry);

    await client.callTool({ name: 'place-order' });

    expect(seenInput).toEqual({});
  });

  it('answers -32602 when the registry does not know the tool, without touching the buses', async () => {
    const commandBus = new StubCommandBus();
    const queryBus = new StubQueryBus();
    const client = await connectPair(new McpToolRegistry(commandBus, queryBus));

    const error = await client.callTool({ name: 'ghost', arguments: {} }).catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(McpError);
    expect(error).toMatchObject({ code: ErrorCode.InvalidParams, data: undefined });
    expect((error as McpError).message).toContain('Unknown tool: ghost');
    expect(commandBus.dispatched).toEqual([]);
    expect(queryBus.asked).toEqual([]);
  });
});

describe('registerMcpTools with a context factory', () => {
  const authInfo: AuthInfo = { token: 'token', clientId: 'client', scopes: [], extra: { userId: 'u-1' } };

  function setup(): { commandBus: StubCommandBus; registry: McpToolRegistry; built: unknown[] } {
    const commandBus = new StubCommandBus('order-1');
    const registry = new McpToolRegistry(commandBus, new StubQueryBus());
    const built: unknown[] = [];
    registry.register<string>({
      name: 'place-order',
      description: 'Places an order',
      createMessage: (input) => {
        built.push(input);
        return new PlaceOrder('book');
      },
    });
    return { commandBus, registry, built };
  }

  const contextOf = (userId: unknown): IExecutionContext => ({
    correlationId: 'c-1',
    causationId: null,
    userId: userId as string,
    tenantId: null,
  });

  it.each([
    ['a context', (userId: unknown) => contextOf(userId)],
    ['a promise of a context', (userId: unknown) => Promise.resolve(contextOf(userId))],
  ])('gives the bus %s built from the data of the request', async (_case, build) => {
    const { commandBus, registry } = setup();
    const client = await connectPair(registry, undefined, (extra) => build(extra.authInfo?.extra?.['userId']), authInfo);

    await client.callTool({ name: 'place-order', arguments: {} });

    expect(commandBus.contexts).toEqual([contextOf('u-1')]);
  });

  it('gives the bus no context without a factory', async () => {
    const { commandBus, registry } = setup();
    const client = await connectPair(registry, undefined, undefined, authInfo);

    await client.callTool({ name: 'place-order', arguments: {} });

    expect(commandBus.contexts).toEqual([undefined]);
  });

  it.each([
    ['a kit exception', new UnauthenticatedException(), 'UNAUTHENTICATED', 401, new UnauthenticatedException().message],
    ['any other error', new Error('secret'), 'INTERNAL_ERROR', 500, 'An unexpected error occurred.'],
  ])('answers %s thrown by the factory and does not run the tool', async (_case, error, code, status, message) => {
    const { commandBus, registry, built } = setup();
    const client = await connectPair(registry, undefined, () => Promise.reject(error));

    const result = await client.callTool({ name: 'place-order', arguments: {} });

    expect(result).toEqual({ isError: true, content: [{ type: 'text', text: JSON.stringify({ code, status, message }) }] });
    expect(built).toEqual([]);
    expect(commandBus.dispatched).toEqual([]);
  });
});

describe('registerMcpTools when a tool fails', () => {
  const SECRET = 'connect ECONNREFUSED postgres://admin:s3cret@10.0.0.4:5432';
  const HIDDEN = errorResult('INTERNAL_ERROR', 500, 'An unexpected error occurred.');

  /** The whole result the client must see, so nothing else of the error can slip through. */
  function errorResult(code: string, status: number, message: string): unknown {
    return { isError: true, content: [{ type: 'text', text: JSON.stringify({ code, status, message }) }] };
  }

  async function callFailingWith(error: unknown, statuses?: ErrorStatusRegistry): Promise<unknown> {
    const registry = new McpToolRegistry(new FailingCommandBus(error), new StubQueryBus());
    registry.register<string>({
      name: 'place-order',
      description: 'Places an order',
      createMessage: () => new PlaceOrder('book'),
    });
    const client = await connectPair(registry, statuses);
    return client.callTool({ name: 'place-order', arguments: {} });
  }

  it.each([
    ['a plain error', new Error(SECRET)],
    ['an error with an integer code and data', Object.assign(new Error(SECRET), { code: 1234, data: { dsn: SECRET } })],
    ['an MCP SDK error', new McpError(ErrorCode.InvalidParams, SECRET, { dsn: SECRET })],
    ['something that is not an error', SECRET],
  ])('hides everything about %s', async (_case, error) => {
    expect(await callFailingWith(error)).toEqual(HIDDEN);
  });

  it('keeps the message of a kit exception that maps below 500', async () => {
    const error = new InvalidEmailException('missing @');
    expect(await callFailingWith(error)).toEqual(errorResult('INVALID_EMAIL', 400, error.message));
  });

  it('hides the message of a context exception until its code is registered', async () => {
    expect(await callFailingWith(new OutOfStockException())).toEqual(
      errorResult('OUT_OF_STOCK', 500, 'An unexpected error occurred.'),
    );
    expect(await callFailingWith(new OutOfStockException(), new ErrorStatusRegistry({ OUT_OF_STOCK: 409 }))).toEqual(
      errorResult('OUT_OF_STOCK', 409, 'Out of stock: book'),
    );
  });

  it('hides an error thrown while building the message or serializing the result', async () => {
    const fail = (): never => {
      throw new Error(SECRET);
    };
    const registry = new McpToolRegistry(new StubCommandBus('order-1'), new StubQueryBus());
    registry.register<string>({ name: 'bad-input', description: 'Fails to build', createMessage: fail });
    registry.register<string>({
      name: 'bad-output',
      description: 'Fails to serialize',
      createMessage: () => new PlaceOrder('book'),
      serializeResult: fail,
    });
    const client = await connectPair(registry);

    expect(await client.callTool({ name: 'bad-input', arguments: {} })).toEqual(HIDDEN);
    expect(await client.callTool({ name: 'bad-output', arguments: {} })).toEqual(HIDDEN);
  });
});

describe('registerMcpTools with onError', () => {
  const HIDDEN = {
    isError: true,
    content: [
      { type: 'text', text: JSON.stringify({ code: 'INTERNAL_ERROR', status: 500, message: 'An unexpected error occurred.' }) },
    ],
  };
  const error = new Error('secret');
  const fail = (): never => {
    throw error;
  };
  const createMessage = (): PlaceOrder => new PlaceOrder('book');

  it.each([
    ['the handler', new FailingCommandBus(error), { createMessage }, undefined],
    ['createMessage', new StubCommandBus(), { createMessage: fail }, undefined],
    ['serializeResult', new StubCommandBus('order-1'), { createMessage, serializeResult: fail }, undefined],
    ['createContext', new StubCommandBus(), { createMessage }, fail],
  ])('hands over what %s throws with the name of the tool, once', async (_case, bus, tool, createContext) => {
    const registry = new McpToolRegistry(bus, new StubQueryBus());
    registry.register<string>({ name: 'place-order', description: 'Places an order', ...tool });
    const reported: unknown[][] = [];
    const client = await connectPair(registry, undefined, createContext, undefined, (...args) => reported.push(args));

    expect(await client.callTool({ name: 'place-order', arguments: {} })).toEqual(HIDDEN);
    expect(reported).toHaveLength(1);
    expect(reported[0]?.[0]).toBe(error);
    expect(reported[0]?.[1]).toBe('place-order');
  });

  it('reports neither a success nor an unknown tool', async () => {
    const registry = new McpToolRegistry(new StubCommandBus('order-1'), new StubQueryBus());
    registry.register<string>({ name: 'place-order', description: 'Places an order', createMessage });
    const reported: unknown[] = [];
    const client = await connectPair(registry, undefined, undefined, undefined, (...args) => reported.push(args));

    await client.callTool({ name: 'place-order', arguments: {} });
    await client.callTool({ name: 'ghost', arguments: {} }).catch(() => undefined);

    expect(reported).toEqual([]);
  });

  it.each([
    ['throws', () => { throw new Error('logger down'); }],
    ['rejects', () => Promise.reject(new Error('logger down'))],
  ])('answers the same when onError %s', async (_case, onError) => {
    const registry = new McpToolRegistry(new FailingCommandBus(error), new StubQueryBus());
    registry.register<string>({ name: 'place-order', description: 'Places an order', createMessage });
    const client = await connectPair(registry, undefined, undefined, undefined, onError);

    expect(await client.callTool({ name: 'place-order', arguments: {} })).toEqual(HIDDEN);
  });
});
