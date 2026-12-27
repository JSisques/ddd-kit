import type { IStandardSchemaV1 } from '../validation/standard-schema.js';

/**
 * What the app that asks for a job and the one that runs it share. `data` is the schema of its data, which
 * travels as JSON: use a schema that accepts its own output, not one that turns a string into a `Date`.
 */
export interface IJobContract<TSchema extends IStandardSchemaV1 = IStandardSchemaV1> {
  readonly queue: string;
  readonly name: string;
  readonly data: TSchema;
}
