# ADR-0037: A job is an order for one worker, with its own port

- **Status:** Accepted
- **Date:** 2026-12-27

## Decision

| What | Decision |
|------|----------|
| Contract | `IJobContract`: the queue, the name and the schema of the data. The app that asks for the job and the one that runs it share it |
| Ask for a job | `IJobPublisher.publish(contract, { id, data })`. The type of `data` is the output of the schema |
| Run a job | `IJobHandler.run({ id, data })`. It may run more than once for the same `id` |
| The queue does not answer | `JobNotPublishedException`, 503. The failure of the adapter is its `cause` |
| Wrong data | `InvalidJobDataException`, thrown by the adapter before the handler. It must not retry the job |
| Tests | `InMemoryJobPublisher` records the jobs, and `failWith` makes it fail |
| Where they live | The ports and the exceptions in `application`, without any library. The adapters, such as BullMQ, belong to the application or to nestjs-kit |

## Context

An application needs to ask another one for work, or to run it on a schedule, and the kit only had ports for integration events ([#478](https://github.com/JSisques/ddd-kit/issues/478)).

- **Declaring the ports in nestjs-kit:** the `application` layer would import a NestJS package only for a type.
- **Using `IMessagePublisher`:** it sends a fact to every subscriber, and its failure keeps the event in the outbox instead of telling the caller.

## Consequences

- A job does not go through the outbox. A command that saves data must not publish a job too, because one of the two could fail alone: it appends an integration event, and its consumer does the work or asks for the job.
- After a `JobNotPublishedException` the job may be in the queue anyway. The caller repeats it with the same `id`, and the handler must accept running twice.
- The data travels as JSON and the schema validates it again when it arrives, so the schema must accept its own output.
- `INVALID_JOB_DATA` has no registered status: it is raised in a worker, with no client waiting.
- Schedules, retries, concurrency and the shutdown are configuration of each adapter.
