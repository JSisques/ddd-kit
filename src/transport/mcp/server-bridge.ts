import {
  CallToolRequestSchema,
  ErrorCode,
  ListToolsRequestSchema,
  McpError,
  type ServerNotification,
  type ServerRequest,
} from '@modelcontextprotocol/sdk/types.js';
import type { Server } from '@modelcontextprotocol/sdk/server/index.js';
import type { RequestHandlerExtra } from '@modelcontextprotocol/sdk/shared/protocol.js';

import type { IExecutionContext } from '../../application/execution-context/execution-context.js';
import { ErrorStatusRegistry } from '../errors/error-status-registry.js';
import { toMcpErrorResult } from './mcp-error.js';
import type { McpToolRegistry } from './tool-registry.js';

/**
 * Registers every tool of `registry` on the MCP SDK `server`: `tools/list` advertises each tool's
 * name, description and input schema, and `tools/call` hands the request arguments to the registry, which
 * dispatches the command or query through the buses and returns the serialized result as text
 * content. Build the `server` with the `tools` capability.
 *
 * A tool that fails answers a result with `isError: true`, built by `toMcpErrorResult`: `statuses` maps
 * the exception codes, and only exceptions below 500 show their message, so register the codes of your
 * contexts there. An unknown tool is a request error, `-32602` (invalid params).
 *
 * `createContext` builds the execution context of a call from the data the SDK has about the request
 * (`authInfo`, `sessionId`, `requestInfo`...), and the bus handles the message with it. It runs before the tool;
 * what it throws is answered like a tool failure, and the tool does not run. It does not verify anything:
 * `authInfo` is only as trustworthy as the auth layer of the SDK, or of the app, that filled it.
 *
 * The SDK is an optional peer that only this subpath of the kit imports, so importing the package
 * root installs nothing extra.
 */
export function registerMcpTools(
  registry: McpToolRegistry,
  server: Server,
  statuses: ErrorStatusRegistry = new ErrorStatusRegistry(),
  createContext?: (
    extra: RequestHandlerExtra<ServerRequest, ServerNotification>,
  ) => IExecutionContext | Promise<IExecutionContext>,
): void {
  server.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: registry.list().map((tool) => ({
      name: tool.name,
      description: tool.description,
      // The tool builds its message from the raw input, so without a schema of its own any object is accepted.
      inputSchema: tool.inputSchema ?? { type: 'object' as const },
    })),
  }));
  server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
    const { name, arguments: input = {} } = request.params;
    if (!registry.has(name)) throw new McpError(ErrorCode.InvalidParams, `Unknown tool: ${name}`);
    try {
      const context = await createContext?.(extra);
      return { content: [{ type: 'text' as const, text: await registry.dispatch(name, input, context) }] };
    } catch (error) {
      return toMcpErrorResult(error, statuses);
    }
  });
}
