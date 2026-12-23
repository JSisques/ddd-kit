# ADR-0016: Integration events travel through an outbox and an inbox

- **Status:** Accepted, amended by [ADR-0024](0024-the-inbox-claims-a-message-before-the-work-runs.md)
- **Date:** 2026-12-14

## Decision

| What | Decision |
|------|----------|
| Integration events | `IntegrationEvent` is a public, versioned contract apart from `DomainEvent`. A translator port turns a domain event into zero or more integration events. Only integration events leave the bounded context |
| Serializer | An `IMessageSerializer` port with a JSON default, and a registry from event name and version to the schema of the payload to deserialize |
| Broker | `IMessagePublisher` and `IMessageConsumer` ports with in-memory implementations |
| Retry | A `RetryPolicy`: exponential backoff with jitter and a maximum of attempts, used by the relay, the consumer and any external call |
| Dead letter | An `IDeadLetterQueue` port receives the messages that can never be published, and the events whose handler keeps failing |
| Outbox | An `IOutbox` port written inside the unit of work, and an `OutboxRelay` that claims pending entries, publishes them and marks them sent. Delivery is at least once |
| Inbox | An `IInbox` port remembers processed `eventId`s, and an event-bus middleware drops duplicates |

## Context

`sisques-labs/nestjs-kit` published events best-effort: its publisher and event store logged failures and never propagated them, and its consumer swallowed handler errors. Events could be lost silently. The outbox removes the loss; at-least-once delivery brings duplicates, which the inbox removes. The owner chose every piece (2026-12-14). [ADR-0004](0004-in-memory-repositories-and-criteria-evaluator.md) left the outbox for later; this is that later.

## Consequences

- No failure is swallowed: a message is published, kept pending, or sent to the dead letter queue.
- The publisher says which failures belong to the message, with `MessageRejectedException`; only those go to the dead letter queue. The relay takes any other failure for an outage: it stops, rejects and leaves the entries pending. A publisher that never uses the exception loses nothing, but a message it cannot publish blocks the ones behind it (decided in issue [#173](https://github.com/JSisques/ddd-kit/issues/173)).
- The registry first mapped a name to a class. An integration event has no class, so nothing used it, and two versions looked the same. It now holds a [Standard Schema](0007-input-is-validated-through-standard-schema.md) per name and version, and the serializer checks the payload with it (decided in issue [#218](https://github.com/JSisques/ddd-kit/issues/218)).
- `OutboxRelay` requires an `IDeadLetterQueue`: without one, a rejected message would block every entry behind it, or be swallowed (decided in issue [#213](https://github.com/JSisques/ddd-kit/issues/213)).
- With one relay, `relay()` publishes in append order and never overtakes a pending entry. A dead-lettered message is the only gap in that order.
- Several relays share the work: each claims a batch of entries for a lease, so an entry belongs to one relay until its lease ends. The price is the order: there is none between relays, and the entries of a relay that died wait for its lease while later ones go out. An application that needs the order runs one relay and, after a crash, waits for the lease before the new process relays ([#206](https://github.com/JSisques/ddd-kit/issues/206)).
- `MessageConsumerPipeline` applies the inbox, the retry policy and the dead letter queue, in that order. An event it dead-letters is released in the inbox and not marked as processed, so it can be replayed with the same `eventId` (decided in issue [#196](https://github.com/JSisques/ddd-kit/issues/196)).
- An integration event carries the correlation, causation and tenant of the operation that produced it, and the consumer restores them around its handler. The user does not cross the boundary (decided in issue [#189](https://github.com/JSisques/ddd-kit/issues/189)).
- A domain model can change without breaking consumers, as long as the translator keeps the integration contract.
- Kafka, RabbitMQ, Avro or a schema registry are adapters of the application.
