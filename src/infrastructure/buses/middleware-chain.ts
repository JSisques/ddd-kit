import type { IBusMiddleware } from '../../application/middleware/bus-middleware.js';

/** Runs `invoke` through the middlewares in registration order: the first registered wraps the outermost call. */
export async function runWithMiddlewares<TMessage, TResult>(
  middlewares: readonly IBusMiddleware<TMessage, TResult>[],
  message: TMessage,
  invoke: () => Promise<TResult>,
): Promise<TResult> {
  let next = invoke;
  for (const middleware of [...middlewares].reverse()) {
    const inner = next;
    next = () => middleware.handle(message, inner);
  }
  return next();
}