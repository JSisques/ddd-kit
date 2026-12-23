# ADR-0024: The inbox claims a message before the work runs

- **Status:** Accepted
- **Date:** 2026-12-22

## Decision

| What | Decision |
|------|----------|
| Port | `IInbox` has `claim(id)`, `complete(id, token)` and `release(id, token)`, instead of `isProcessed` and `markProcessed` |
| Claim | Atomic. It answers `claimed`, `in-progress` or `processed` |
| Token | `claimed` comes with a token of that claim. `complete` and `release` do nothing when it is not the current one ([#360](https://github.com/JSisques/ddd-kit/issues/360)) |
| Success | The claim is completed. If `complete` fails, its error propagates and the claim is not released |
| Failure | The claim is released and the original error is thrown, also when `release` fails. The error of `release` goes to the optional `onReleaseError` hook, with the id ([#361](https://github.com/JSisques/ddd-kit/issues/361)) |
| Duplicate in progress | `MessageInProgressException` (`MESSAGE_IN_PROGRESS`, 409), from the event middleware and from `dispatchIdempotently` |
| Stored value | `complete(id, token, value?)` stores a value with the id and `processed` returns it |
| Replay | `dispatchIdempotently` stores the result and a SHA-256 of the payload JSON. The same key, scope and payload get the original result with `dispatched: false` |
| Another payload | `IdempotencyKeyReusedException` (`IDEMPOTENCY_KEY_REUSED`, 422) |
| Crash | An adapter must let the claim of a crashed process expire. `InMemoryInbox` does not: its claims die with the process |
| Old ids | `prune(processedBefore)` deletes processed ids with their values, never a claim in progress. It is a method of `IInbox` and not a port of its own, so every adapter has to offer it ([#448](https://github.com/JSisques/ddd-kit/issues/448)) |

This amends the inbox of [ADR-0016](0016-integration-events-travel-through-an-outbox-and-an-inbox.md) and the idempotency key of [ADR-0020](0020-transport-and-presentation-edges.md).

## Context

The old port asked adapters for atomic claims but had no method to do one, so two simultaneous deliveries or requests both ran the work, and a retry after a failed `markProcessed` ran it again ([#241](https://github.com/JSisques/ddd-kit/issues/241)). Dropping the second delivery silently would let the consumer acknowledge a message that is lost if the first run fails.

A duplicate request only learned that it was dropped: a client that lost the first response could not recover it, and a different payload sent with the same key went unnoticed ([#242](https://github.com/JSisques/ddd-kit/issues/242)). Only a hash of the payload is stored, because the payload can hold personal data.

Without a token, a run that outlived its claim could release or complete the claim of the run that replaced it, and let a third one start ([#360](https://github.com/JSisques/ddd-kit/issues/360)).

## Consequences

- Every inbox adapter has to persist the value too, and keeps results, which may hold personal data, as long as it keeps the ids.
- A pruned id can be claimed again, so its message runs again if it arrives. The application decides how long to keep the ids and when to prune; an expiry inside the adapter would hide that moment from it.
- `prune` breaks the inbox adapters written before it: they stop compiling until they add it.
- A result must survive the adapter's serialization: with JSON, a `Date` comes back as a string. `InMemoryInbox` copies it with `structuredClone`, so a function in it makes `complete` fail ([#362](https://github.com/JSisques/ddd-kit/issues/362)).
- The payload is compared as JSON as written, so the same properties in another order are another payload. A `Map`, a `Set` or a non-finite number in it throws a `TypeError`, because JSON writes different ones alike ([#363](https://github.com/JSisques/ddd-kit/issues/363)).
- While the first request runs, a second one gets `MESSAGE_IN_PROGRESS` even with another payload.
- Every inbox adapter has to be rewritten; 0.2.0 is not released yet.
- A consumer must treat `MessageInProgressException` like any other failure and let the broker deliver the message again. A retry with backoff may succeed once the first run ends.
- A handler that delivers its own event again gets the exception instead of running inside itself.
- The expiry has to be longer than the work takes, or a duplicate runs while the first run is still going. The token does not prevent that: it only keeps the first run from ending the claim of the second.
- After a failed `complete` the id stays claimed: duplicates are rejected until the claim expires, and the work runs again after that. Handlers that must not repeat still have to be idempotent.
