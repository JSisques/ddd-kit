/** Cross-cutting concern that wraps every bus operation. The first registered middleware is the outermost. */
export interface IBusMiddleware<TMessage = unknown, TResult = unknown> {
  handle(message: TMessage, next: () => Promise<TResult>): Promise<TResult>;
}