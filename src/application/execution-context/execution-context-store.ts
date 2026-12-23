import type { IExecutionContext, IHandledMessage } from './execution-context.js';

/**
 * Port that carries the handled message around the execution of a handler, so events and
 * middlewares read the context through `currentHandledMessage()` / `currentExecutionContext()`
 * instead of receiving it by hand. The default store uses `AsyncLocalStorage` when the runtime offers it, as
 * Node does, and otherwise a portable one (a list of the runs in progress).
 */
export interface IExecutionContextStore {
  /**
   * True when a run can read the message of another run that overlaps it. Nothing then inherits a user
   * or a tenant from the current message, because it may belong to someone else. Leave it out in a
   * store that keeps overlapping runs apart.
   */
  readonly sharesRuns?: boolean;
  /** Runs `fn` with `message` as the current handled message, restoring whatever was current before. */
  run<T>(message: IHandledMessage, fn: () => T | Promise<T>): T | Promise<T>;
  /** The message being handled right now, or undefined when no message is being handled. */
  current(): IHandledMessage | undefined;
}

/**
 * Portable store, the default on a runtime without `AsyncLocalStorage`: it keeps the runs still in progress, in start order, and reports the
 * message of the latest one. Each run removes its own entry when it settles, whatever the order, so
 * nested runs restore the enclosing message and nothing stays current once every run has settled.
 * Limitation: overlapping runs share one list, so while they overlap a run can read the message of
 * another run that started after it. That is why it declares `sharesRuns`.
 */
class SlotExecutionContextStore implements IExecutionContextStore {
  readonly sharesRuns = true;
  private readonly active: { readonly message: IHandledMessage }[] = [];

  run<T>(message: IHandledMessage, fn: () => T | Promise<T>): T | Promise<T> {
    // A fresh entry per run, so a run removes its own entry even when another run carries the same message.
    const entry = { message };
    this.active.push(entry);
    const settle = (): void => {
      const index = this.active.lastIndexOf(entry);
      if (index !== -1) this.active.splice(index, 1);
    };
    let result: T | Promise<T>;
    try {
      result = fn();
    } catch (error) {
      settle();
      throw error;
    }
    if (result instanceof Promise) return result.finally(settle);
    settle();
    return result;
  }

  current(): IHandledMessage | undefined {
    return this.active.at(-1)?.message;
  }
}

interface IAsyncLocalStorage<T> {
  run<R>(value: T, fn: () => R): R;
  getStore(): T | undefined;
}

interface IAsyncHooksModule {
  readonly AsyncLocalStorage: new <T>() => IAsyncLocalStorage<T>;
}

/**
 * The store used until another one is configured. It asks the runtime for `node:async_hooks` instead
 * of importing it, so this layer still loads where the module does not exist, such as a browser.
 */
function createDefaultStore(): IExecutionContextStore {
  const runtime = globalThis as {
    process?: { getBuiltinModule?: (id: string) => IAsyncHooksModule | undefined };
  };
  const asyncHooks = runtime.process?.getBuiltinModule?.('node:async_hooks');
  if (asyncHooks === undefined) return new SlotExecutionContextStore();
  const storage = new asyncHooks.AsyncLocalStorage<IHandledMessage>();
  return {
    run: (message, fn) => storage.run(message, fn),
    current: () => storage.getStore(),
  };
}

let store: IExecutionContextStore = createDefaultStore();

/** Replaces the store that carries the handled message. Call it once, at the composition root. */
export function configureExecutionContextStore(next: IExecutionContextStore): void {
  store = next;
}

/** Runs `fn` with `message` as the handled message current during the run; the previous value is restored when it ends. */
export function runWithMessage<T>(message: IHandledMessage, fn: () => T | Promise<T>): T | Promise<T> {
  return store.run(message, fn);
}

/**
 * The message being handled right now, or undefined when no message is being handled. When the store
 * `sharesRuns` it may be the one of an overlapping run, so do not authorize with its user or tenant.
 */
export function currentHandledMessage(): IHandledMessage | undefined {
  return store.current();
}

/**
 * The context that a message created now takes from the one being handled: its correlation, its id as
 * the cause, and its user and tenant. The last two are null when the store `sharesRuns`: pass the
 * context explicitly there. Undefined when no message is being handled.
 */
export function inheritedExecutionContext(): IExecutionContext | undefined {
  const handled = store.current();
  if (handled === undefined) return undefined;
  const { correlationId, userId, tenantId } = handled.context;
  const identity = store.sharesRuns === true ? { userId: null, tenantId: null } : { userId, tenantId };
  return { correlationId, causationId: handled.messageId, ...identity };
}

/**
 * The execution context of the message being handled, or undefined when no message is being handled.
 * The warning of `currentHandledMessage` applies to it too.
 */
export function currentExecutionContext(): IExecutionContext | undefined {
  return store.current()?.context;
}