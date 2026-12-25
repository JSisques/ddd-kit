import { describe, expect, it } from 'vitest';

import type { CommandResult } from '../../application/commands/command.js';
import { Command } from '../../application/commands/command.js';
import type { ICommandBus } from '../../application/commands/command-bus.js';
import type { QueryResult } from '../../application/queries/query.js';
import { Query } from '../../application/queries/query.js';
import type { IExecutionContext } from '../../application/execution-context/execution-context.js';
import type { IQueryBus } from '../../application/queries/query-bus.js';
import { InvalidRequestException } from '../../application/exceptions/invalid-request.exception.js';
import type { IStandardSchemaV1 } from '../../application/validation/standard-schema.js';
import { validateInput } from '../validation/validate-input.js';
import type { IMcpTool } from './tool-registry.js';
import { McpToolRegistry } from './tool-registry.js';

class PlaceOrder extends Command<string> {
  constructor(readonly sku: string) {
    super();
  }
}

class GetOrder extends Query<{ sku: string }> {
  constructor(readonly id: string) {
    super();
  }
}

/** Command bus stub: records every dispatched command and answers with `result` or throws `error`. */
class StubCommandBus implements ICommandBus {
  readonly dispatched: Command<unknown>[] = [];
  readonly contexts: (IExecutionContext | undefined)[] = [];

  constructor(
    private readonly result: unknown = undefined,
    private readonly error?: Error,
  ) {}

  dispatch<TCommand extends Command<unknown>>(
    command: TCommand,
    context?: IExecutionContext,
  ): Promise<CommandResult<TCommand>> {
    this.dispatched.push(command);
    this.contexts.push(context);
    if (this.error !== undefined) {
      return Promise.reject(this.error);
    }
    return Promise.resolve(this.result as CommandResult<TCommand>);
  }
}

/** Query bus stub: records every asked query and answers with `result` or throws `error`. */
class StubQueryBus implements IQueryBus {
  readonly asked: Query<unknown>[] = [];
  readonly contexts: (IExecutionContext | undefined)[] = [];

  constructor(
    private readonly result: unknown = undefined,
    private readonly error?: Error,
  ) {}

  ask<TQuery extends Query<unknown>>(query: TQuery, context?: IExecutionContext): Promise<QueryResult<TQuery>> {
    this.asked.push(query);
    this.contexts.push(context);
    if (this.error !== undefined) {
      return Promise.reject(this.error);
    }
    return Promise.resolve(this.result as QueryResult<TQuery>);
  }
}

/** A hand-written asynchronous Standard Schema that wants a string `sku`. */
const skuSchema: IStandardSchemaV1<unknown, { sku: string }> = {
  '~standard': {
    version: 1,
    vendor: 'test',
    validate: (value) => {
      const { sku } = value as { sku?: unknown };
      return Promise.resolve(
        typeof sku === 'string' ? { value: { sku } } : { issues: [{ message: 'must be a string', path: ['sku'] }] },
      );
    },
  },
};

describe('McpToolRegistry', () => {
  describe('with a tool that validates its input with validateInput', () => {
    function validatingRegistry(commandBus: ICommandBus): McpToolRegistry {
      const registry = new McpToolRegistry(commandBus, new StubQueryBus());
      registry.register<string>({
        name: 'place-order',
        description: 'Places an order',
        createMessage: async (input) => new PlaceOrder((await validateInput(skuSchema, input)).sku),
      });
      return registry;
    }

    it('awaits the message and dispatches it as a command', async () => {
      const commandBus = new StubCommandBus('order-1');

      await expect(validatingRegistry(commandBus).dispatch('place-order', { sku: 'book' })).resolves.toBe('"order-1"');
      expect(commandBus.dispatched).toHaveLength(1);
      expect(commandBus.dispatched[0]).toBeInstanceOf(PlaceOrder);
      expect(commandBus.dispatched[0]).toMatchObject({ sku: 'book' });
    });

    it('rejects invalid input without dispatching anything', async () => {
      const commandBus = new StubCommandBus('order-1');

      await expect(validatingRegistry(commandBus).dispatch('place-order', { sku: 42 })).rejects.toBeInstanceOf(
        InvalidRequestException,
      );
      expect(commandBus.dispatched).toEqual([]);
    });
  });

  it('dispatches a command tool through the command bus and returns the JSON-serialized result', async () => {
    const commandBus = new StubCommandBus('order-1');
    const registry = new McpToolRegistry(commandBus, new StubQueryBus());
    registry.register<string>({
      name: 'place-order',
      description: 'Places an order',
      createMessage: (input) => new PlaceOrder((input as { sku: string }).sku),
    });

    const serialized = await registry.dispatch('place-order', { sku: 'book' });

    expect(serialized).toBe(JSON.stringify('order-1'));
    expect(commandBus.dispatched).toHaveLength(1);
    expect(commandBus.dispatched[0]).toBeInstanceOf(PlaceOrder);
    expect(commandBus.dispatched[0]).toMatchObject({ sku: 'book' });
  });

  it('dispatches a query tool through the query bus and returns the JSON-serialized result', async () => {
    const queryBus = new StubQueryBus({ sku: 'book' });
    const registry = new McpToolRegistry(new StubCommandBus(), queryBus);
    registry.register<{ sku: string }>({
      name: 'get-order',
      description: 'Reads an order',
      createMessage: (input) => new GetOrder((input as { id: string }).id),
    });

    const serialized = await registry.dispatch('get-order', { id: 'order-1' });

    expect(serialized).toBe(JSON.stringify({ sku: 'book' }));
    expect(queryBus.asked).toHaveLength(1);
    expect(queryBus.asked[0]).toBeInstanceOf(GetOrder);
    expect(queryBus.asked[0]).toMatchObject({ id: 'order-1' });
  });

  it('serializes a void command result as null and dispatches it exactly once', async () => {
    class DoNothing extends Command {}
    const commandBus = new StubCommandBus();
    const registry = new McpToolRegistry(commandBus, new StubQueryBus());
    registry.register({
      name: 'do-nothing',
      description: 'Does nothing',
      createMessage: () => new DoNothing(),
    });

    const serialized = await registry.dispatch('do-nothing', {});

    expect(serialized).toBe('null');
    expect(commandBus.dispatched).toHaveLength(1);
  });

  it('serializes a query result of undefined as null', async () => {
    class ReadNothing extends Query<void> {}
    const queryBus = new StubQueryBus();
    const registry = new McpToolRegistry(new StubCommandBus(), queryBus);
    registry.register<void>({
      name: 'read-nothing',
      description: 'Reads nothing',
      createMessage: () => new ReadNothing(),
    });

    const serialized = await registry.dispatch('read-nothing', {});

    expect(serialized).toBe('null');
    expect(queryBus.asked).toHaveLength(1);
  });

  it('uses the tool serializer when the tool defines one', async () => {
    const registry = new McpToolRegistry(new StubCommandBus('order-1'), new StubQueryBus());
    registry.register<string>({
      name: 'place-order',
      description: 'Places an order',
      createMessage: (input) => new PlaceOrder((input as { sku: string }).sku),
      serializeResult: (result) => `order:${result}`,
    });

    await expect(registry.dispatch('place-order', { sku: 'book' })).resolves.toBe('order:order-1');
  });

  it('calls the serializer of a class-based tool on the tool instance', async () => {
    class OrderTool implements IMcpTool<string> {
      readonly name = 'place-order';
      readonly description = 'Places an order';
      private readonly prefix = 'order:';

      createMessage(input: unknown): Command<string> {
        return new PlaceOrder((input as { sku: string }).sku);
      }

      serializeResult(result: string): string {
        return `${this.prefix}${result}`;
      }
    }

    const commandBus = new StubCommandBus('order-1');
    const registry = new McpToolRegistry(commandBus, new StubQueryBus());
    registry.register(new OrderTool());

    const serialized = await registry.dispatch('place-order', { sku: 'book' });

    expect(serialized).toBe('order:order-1');
    expect(commandBus.dispatched).toHaveLength(1);
  });

  it('lists the registered tools with their name and description, in registration order', () => {
    const registry = new McpToolRegistry(new StubCommandBus(), new StubQueryBus());
    registry.register<string>({
      name: 'place-order',
      description: 'Places an order',
      createMessage: (input) => new PlaceOrder((input as { sku: string }).sku),
    });
    registry.register<{ sku: string }>({
      name: 'get-order',
      description: 'Reads an order',
      createMessage: (input) => new GetOrder((input as { id: string }).id),
    });

    expect(registry.has('place-order')).toBe(true);
    expect(registry.has('ghost')).toBe(false);
    expect(registry.list()).toEqual([
      { name: 'place-order', description: 'Places an order' },
      { name: 'get-order', description: 'Reads an order' },
    ]);
  });

  it('lists the input schema of a tool that declares one, without validating the input against it', async () => {
    const inputSchema = { type: 'object' as const, properties: { sku: { type: 'string' } }, required: ['sku'] };
    const commandBus = new StubCommandBus('order-1');
    const registry = new McpToolRegistry(commandBus, new StubQueryBus());
    registry.register<string>({
      name: 'place-order',
      description: 'Places an order',
      inputSchema,
      createMessage: () => new PlaceOrder('book'),
    });

    expect(registry.list()).toEqual([{ name: 'place-order', description: 'Places an order', inputSchema }]);
    await registry.dispatch('place-order', {});
    expect(commandBus.dispatched).toHaveLength(1);
  });

  it('passes the given context to the command and query buses, and none when there is none', async () => {
    const commandBus = new StubCommandBus('order-1');
    const queryBus = new StubQueryBus();
    const registry = new McpToolRegistry(commandBus, queryBus);
    registry.register<string>({ name: 'place', description: 'Command', createMessage: () => new PlaceOrder('book') });
    registry.register<{ sku: string }>({ name: 'get', description: 'Query', createMessage: () => new GetOrder('1') });
    const context = { correlationId: 'c-1', causationId: null, userId: 'u-1', tenantId: 't-1' };

    await registry.dispatch('place', {}, context);
    await registry.dispatch('get', {}, context);
    await registry.dispatch('place', {});
    await registry.dispatch('get', {});

    expect(commandBus.contexts).toEqual([context, undefined]);
    expect(queryBus.contexts).toEqual([context, undefined]);
  });

  it('rejects dispatch of a tool that is not registered without touching the buses', async () => {
    const commandBus = new StubCommandBus();
    const queryBus = new StubQueryBus();
    const registry = new McpToolRegistry(commandBus, queryBus);

    await expect(registry.dispatch('ghost', {})).rejects.toThrow(/no tool registered for name "ghost"/);
    expect(commandBus.dispatched).toEqual([]);
    expect(queryBus.asked).toEqual([]);
  });

  it('rejects dispatch when building the message fails, without touching the buses', async () => {
    const commandBus = new StubCommandBus();
    const registry = new McpToolRegistry(commandBus, new StubQueryBus());
    registry.register<string>({
      name: 'place-order',
      description: 'Places an order',
      createMessage: (input) => {
        throw new Error(`invalid input ${JSON.stringify(input)}`);
      },
    });

    await expect(registry.dispatch('place-order', { sku: 42 })).rejects.toThrow('invalid input {"sku":42}');
    expect(commandBus.dispatched).toEqual([]);
  });

  it('propagates the error thrown by the bus', async () => {
    const failure = new Error('handler failed');
    const registry = new McpToolRegistry(new StubCommandBus(undefined, failure), new StubQueryBus());
    registry.register<string>({
      name: 'place-order',
      description: 'Places an order',
      createMessage: (input) => new PlaceOrder((input as { sku: string }).sku),
    });

    await expect(registry.dispatch('place-order', { sku: 'book' })).rejects.toBe(failure);
  });

  it.each([
    ['empty', ''],
    ['made of spaces', '   '],
    ['made of tabs and newlines', '\t\n'],
    ['undefined', undefined],
    ['null', null],
    ['not a string', 42],
  ])('refuses to register a tool whose name is %s', (_case, name) => {
    const registry = new McpToolRegistry(new StubCommandBus(), new StubQueryBus());
    registry.register<string>({
      name: 'place-order',
      description: 'Places an order',
      createMessage: (input) => new PlaceOrder((input as { sku: string }).sku),
    });

    expect(() =>
      registry.register({
        name: name as unknown as string,
        description: 'No name',
        createMessage: () => new PlaceOrder('book'),
      }),
    ).toThrow(new Error('McpToolRegistry: the tool name is required'));
    expect(registry.list()).toEqual([{ name: 'place-order', description: 'Places an order' }]);
  });

  it('refuses to register a second tool under an already registered name', () => {
    const registry = new McpToolRegistry(new StubCommandBus(), new StubQueryBus());
    registry.register<string>({
      name: 'place-order',
      description: 'Places an order',
      createMessage: (input) => new PlaceOrder((input as { sku: string }).sku),
    });

    expect(() =>
      registry.register({
        name: 'place-order',
        description: 'Another order',
        createMessage: () => new PlaceOrder('pen'),
      }),
    ).toThrow(/a tool named "place-order" is already registered/);
    expect(registry.list()).toHaveLength(1);
  });
});