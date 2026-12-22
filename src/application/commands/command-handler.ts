import type { Command, CommandResult } from './command.js';

/** Runs one command type. Each command type has exactly one handler. Fails by throwing. */
export interface ICommandHandler<TCommand extends Command<unknown>> {
  /** Declared as a property, not a method, so TypeScript refuses a handler that needs a subclass of `TCommand`. */
  readonly execute: (command: TCommand) => Promise<CommandResult<TCommand>>;
}
