import { AsyncLocalStorage } from 'node:async_hooks';

import type { IHandledMessage } from '../../application/execution-context/execution-context.js';
import type { IExecutionContextStore } from '../../application/execution-context/execution-context-store.js';

/**
 * Store that carries the handled message with `AsyncLocalStorage`: every run, including
 * interleaved concurrent ones, keeps its own message, so a dispatch never misattributes another
 * one. The default store already works this way where `process.getBuiltinModule` exists, as in the
 * supported Node versions. Configure this one on a runtime that has `node:async_hooks` but not that
 * function, once, at the composition root:
 * `configureExecutionContextStore(new AsyncLocalStorageExecutionContextStore())`.
 */
export class AsyncLocalStorageExecutionContextStore implements IExecutionContextStore {
  private readonly storage = new AsyncLocalStorage<IHandledMessage>();

  run<T>(message: IHandledMessage, fn: () => T | Promise<T>): T | Promise<T> {
    return this.storage.run(message, fn);
  }

  current(): IHandledMessage | undefined {
    return this.storage.getStore();
  }
}