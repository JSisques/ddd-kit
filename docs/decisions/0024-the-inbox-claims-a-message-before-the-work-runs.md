# ADR-0024: The inbox claims a message before the work runs

- **Status:** Accepted
- **Date:** 2026-12-22

## Decision

| What | Decision |
|------|----------|
| Port | `IInbox` has `claim(id)`, `complete(id)` and `release(id)`, instead of `isProcessed` and `markProcessed` |
| Claim | Atomic. It answers `claimed`, `in-progress` or `processed` |
| Success | The claim is completed. If `complete` fails, its error propagates and the claim is not released |
| Failure | The claim is released and the original error is thrown, also when `release` fails |
| Duplicate in progress | `MessageInProgressException` (`MESSAGE_IN_PROGRESS`, 409), from the event middleware and from `dispatchIdempotently` |
| Crash | An adapter must let the claim of a crashed process expire. `InMemoryInbox` does not: its claims die with the process |

This amends the inbox of [ADR-0016](0016-integration-events-travel-through-an-outbox-and-an-inbox.md) and the idempotency key of [ADR-0020](0020-transport-and-presentation-edges.md).

## Context

The old port asked adapters for atomic claims but had no method to do one, so two simultaneous deliveries or requests both ran the work, and a retry after a failed `markProcessed` ran it again ([#241](https://github.com/JSisques/ddd-kit/issues/241)). Dropping the second delivery silently would let the consumer acknowledge a message that is lost if the first run fails.

## Consequences

- Every inbox adapter has to be rewritten; 0.2.0 is not released yet.
- A consumer must treat `MessageInProgressException` like any other failure and let the broker deliver the message again. A retry with backoff may succeed once the first run ends.
- A handler that delivers its own event again gets the exception instead of running inside itself.
- The expiry has to be longer than the work takes, or a duplicate runs while the first run is still going.
- After a failed `complete` the id stays claimed: duplicates are rejected until the claim expires, and the work runs again after that. Handlers that must not repeat still have to be idempotent.
