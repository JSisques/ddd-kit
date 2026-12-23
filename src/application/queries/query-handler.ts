import type { Query, QueryResult } from './query.js';

/** Answers one query type. Each query type has exactly one handler. Fails by throwing. */
export interface IQueryHandler<TQuery extends Query<unknown>> {
  /** Declared as a property, not a method, so TypeScript refuses a handler that needs a subclass of `TQuery`. */
  readonly execute: (query: TQuery) => Promise<QueryResult<TQuery>>;
}
