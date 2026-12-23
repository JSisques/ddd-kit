import { DomainException } from '../value-objects/domain.exception.js';

/**
 * Part of the `IWriteRepository` and `IDeleteRepository` contracts: the aggregate being saved or deleted was loaded at a version that is
 * no longer the stored one, so another save got there first. The caller reloads and retries, or gives up.
 *
 * The exception is also thrown by the event store port (`IEventStore.append` in
 * `src/domain/events/event-store.ts`) when the `expectedVersion` given does not match the stored version.
 */
export class VersionConflictException extends DomainException<typeof VersionConflictException.CODE> {
  static readonly CODE = 'VERSION_CONFLICT';

  /** The version in the store, whoever throws. */
  readonly storedVersion: number;
  /** The version the caller based its write on. */
  readonly attemptedVersion: number;

  /** `target` names what was being written: the key of the aggregate, or its stream. */
  constructor(target: string, storedVersion: number, attemptedVersion: number) {
    super(
      VersionConflictException.CODE,
      `Version conflict on ${target}: stored version is ${storedVersion}, the caller has ${attemptedVersion}`,
    );
    this.storedVersion = storedVersion;
    this.attemptedVersion = attemptedVersion;
  }
}
