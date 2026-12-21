import type { IExecutionContext, IHandledMessage } from './execution-context.js';

/**
 * Port that carries the handled message around the execution of a handler, so events and
 * middlewares read the context through `currentHandledMessage()` / `currentExecutionContext()`
 * instead of receiving it by hand. The default store is portable (a plain slot); runtimes with
 * `AsyncLocalStorage`, such as Node, can configure a store that also isolates concurrent runs.
 */
export interface IExecutionContextStore {
  /** Runs `fn` with `message` as the current handled message, restoring whatever was current before. */
  run<T>(message: IHandledMessage, fn: () => T | Promise<T>): T | Promise<T>;
  /** The message being handled right now, or undefined when no message is being handled. */
  current(): IHandledMessage | undefined;
}

/**
 * Default portable store: one slot that saves the previous message, sets the new one, runs `fn`
 * and restores the previous value in `finally`, so nested runs are safe. Limitation: interleaved
 * concurrent dispatches share the slot, so a run can misattribute another run's message outside
 * Node; configure an `AsyncLocalStorage` store on runtimes that have one.
 */
class SlotExecutionContextStore implements IExecutionContextStore {
  private message: IHandledMessage | undefined;

  run<T>(message: IHandledMessage, fn: () => T | Promise<T>): T | Promise<T> {
    const previous = this.message;
    this.message = message;
    let result: T | Promise<T>;
    try {
      result = fn();
    } catch (error) {
      this.message = previous;
      throw error;
    }
    if (result instanceof Promise) {
      return result.finally(() => {
        this.message = previous;
      });
    }
    this.message = previous;
    return result;
  }

  current(): IHandledMessage | undefined {
    return this.message;
  }
}

let store: IExecutionContextStore = new SlotExecutionContextStore();

/** Replaces the store that carries the handled message, for example with the `AsyncLocalStorage` one on Node. Call it once, at the composition root. */
export function configureExecutionContextStore(next: IExecutionContextStore): void {
  store = next;
}

/** Runs `fn` with `message` as the handled message current during the run; the previous value is restored when it ends. */
export function runWithMessage<T>(message: IHandledMessage, fn: () => T | Promise<T>): T | Promise<T> {
  return store.run(message, fn);
}

/** The message being handled right now, or undefined when no message is being handled. */
export function currentHandledMessage(): IHandledMessage | undefined {
  return store.current();
}

/** The execution context of the message being handled, or undefined when no message is being handled. */
export function currentExecutionContext(): IExecutionContext | undefined {
  return store.current()?.context;
}