import type { IStandardSchemaV1 } from '../validation/standard-schema.js';

/** One version of an integration event contract: its name, its version and the schema of its payload. */
export interface IEventContract {
  /** Stable name of the event, as in `IntegrationEvent.name`. */
  readonly name: string;
  /** Version of the contract, as in `IntegrationEvent.version`. Must be a positive integer. */
  readonly version: number;
  /** Any synchronous [Standard Schema](https://standardschema.dev/) v1 schema, such as one of Zod, Valibot or ArkType. */
  readonly payload: IStandardSchemaV1;
}

/**
 * The integration event contracts a bounded context knows, by name and version. `IMessageSerializer`
 * implementations use it to refuse an unknown contract and to check the payload of a known one
 * ([ADR-0016](../../../docs/decisions/0016-integration-events-travel-through-an-outbox-and-an-inbox.md)).
 * Pure logic, no I/O. The set of contracts stays open: every bounded context registers its own events.
 */
export class EventNameRegistry {
  private readonly byKey = new Map<string, IEventContract>();

  /**
   * Registers `contract` under its name and version, so two versions of one event live side by side.
   * Throws a `TypeError` when the name is empty or the version is not a positive integer, and an
   * `Error` when that name and version already have another schema: a duplicate is a programming
   * error, not a runtime condition. Registering the same schema again is a no-op.
   */
  register(contract: IEventContract): void {
    const { name, version, payload } = contract;
    if (typeof name !== 'string' || name.trim() === '') {
      throw new TypeError('EventNameRegistry.register: name must be a non-empty string');
    }
    if (!Number.isInteger(version) || version < 1) {
      throw new TypeError('EventNameRegistry.register: version must be a positive integer');
    }
    const existing = this.resolve(name, version);
    if (existing !== undefined && existing.payload !== payload) {
      throw new Error(`EventNameRegistry: "${name}" version ${version} is already registered with a different schema`);
    }
    this.byKey.set(keyOf(name, version), { name, version, payload });
  }

  /** The contract registered under `name` and `version`, or `undefined` when there is none. */
  resolve(name: string, version: number): IEventContract | undefined {
    return this.byKey.get(keyOf(name, version));
  }
}

const keyOf = (name: string, version: number): string => `${version}:${name}`;
